import os from "node:os";
import path from "node:path";
import { collectSearchRoots, launchBrowser, loadPlaywright } from "./browser.mjs";
import { normalizeProbeOptions } from "./constants.mjs";
import {
    capturePostClickSnapshot,
    capturePreClickSnapshot,
    checkOverlayDismissal,
    cleanupStuckOverlay,
    collectCrawlCandidates,
    fingerprintsDiffer,
} from "./crawl.mjs";
import { inspectPageState } from "./inspect.mjs";
import { saveAnnotatedScreenshot } from "./screenshot.mjs";
import { startStaticFileServer } from "./server.mjs";

const MAX_CONCURRENT_VIEWPORTS = 4;

function matchesIgnorePattern(urlString, pattern) {
    if (!urlString || !pattern) {
        return false;
    }
    if (pattern.includes("*")) {
        const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
        return new RegExp(escaped, "i").test(urlString);
    }
    return urlString.toLowerCase().includes(pattern.toLowerCase());
}

function shouldIgnoreRuntimeError(runtimeError, ignoreUrls) {
    if (!ignoreUrls || ignoreUrls.length === 0) {
        return false;
    }
    const candidate = runtimeError.url || runtimeError.message || "";
    return ignoreUrls.some((pattern) => matchesIgnorePattern(candidate, pattern));
}

function filterFindingsByRules(items, ignoreRuleSet) {
    if (!ignoreRuleSet || ignoreRuleSet.size === 0) {
        return items;
    }
    return items.filter((item) => !ignoreRuleSet.has(item.kind));
}

function findingSignature(finding) {
    if (finding.kind === "overlap" || finding.kind === "surface-overlap" || finding.kind === "text-occluded") {
        return `${finding.kind}|${finding.first || ""}|${finding.second || ""}`;
    }
    return `${finding.kind}|${finding.element || ""}|${finding.message || finding.src || (finding.sides || []).join(",")}`;
}

function buildStateScreenshotPath(screenshotsDirectory, viewportName, label, stateIndex) {
    const safeSlug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || `state-${stateIndex}`;
    return path.join(screenshotsDirectory, `${viewportName}-${safeSlug}.png`);
}

async function waitForDomSettle(page, { quietMs, maxWaitMs, waitForFonts = false }) {
    await page.evaluate(
        async ({ quietWindowMs, maxBudgetMs, shouldWaitFonts }) => {
            if (shouldWaitFonts && document.fonts && document.fonts.ready) {
                await Promise.race([
                    document.fonts.ready.catch(() => {}),
                    new Promise((resolve) => setTimeout(resolve, 250)),
                ]);
            }
            const root = document.body;
            if (!root) {
                return;
            }
            await new Promise((resolve) => {
                let settled = false;
                let quietTimer = null;
                let observer = null;
                const finish = async () => {
                    if (settled) {
                        return;
                    }
                    settled = true;
                    clearTimeout(quietTimer);
                    clearTimeout(maxTimer);
                    if (observer) {
                        observer.disconnect();
                    }
                    if (!shouldWaitFonts && typeof document.getAnimations === "function") {
                        const pendingTransitions = document
                            .getAnimations({ subtree: true })
                            .filter((animation) => animation.playState === "running" && (animation.effect?.getComputedTiming?.().duration || 0) <= 350);
                        if (pendingTransitions.length > 0) {
                            await Promise.race([
                                Promise.allSettled(pendingTransitions.map((animation) => animation.finished)),
                                new Promise((done) => setTimeout(done, 220)),
                            ]);
                        }
                    }
                    requestAnimationFrame(() => requestAnimationFrame(resolve));
                };
                const resetQuiet = () => {
                    clearTimeout(quietTimer);
                    quietTimer = setTimeout(finish, quietWindowMs);
                };
                const maxTimer = setTimeout(finish, maxBudgetMs);
                observer = new MutationObserver(resetQuiet);
                observer.observe(root, {
                    childList: true,
                    subtree: true,
                    attributes: true,
                    attributeFilter: ["class", "style", "hidden", "open", "aria-expanded", "aria-selected", "aria-pressed", "data-state"],
                });
                resetQuiet();
            });
        },
        { quietWindowMs: quietMs, maxBudgetMs: maxWaitMs, shouldWaitFonts: waitForFonts }
    ).catch(() => {});
}

async function waitForPageReady(page, options) {
    if (options.readyExpression) {
        await page.waitForFunction(options.readyExpression, { timeout: 25000 });
    } else {
        await page.waitForLoadState("load", { timeout: 5000 }).catch(() => {});
        await waitForDomSettle(page, { quietMs: 120, maxWaitMs: 800, waitForFonts: true });
    }
    if (options.waitMilliseconds > 0) {
        await page.waitForTimeout(options.waitMilliseconds);
    }
}

async function crawlInteractiveStates(page, options, baseResult, runtimeErrors, viewport, screenshotsDirectory, ignoreRuleSet) {
    const stateResults = [];
    const deadControls = [];
    const ignoreDeadControls = ignoreRuleSet.has("dead-control") || ignoreRuleSet.has("dead-controls");
    const baseFindingKeys = new Set(baseResult.findings.map(findingSignature));
    const candidates = await collectCrawlCandidates(page, options.maxStates);

    for (let stateIndex = 0; stateIndex < candidates.length; stateIndex += 1) {
        const candidate = candidates[stateIndex];
        const errorsBefore = runtimeErrors.length;
        try {
            const targetLocator = page.locator(`[data-loupe-id="${candidate.probeId}"]`).first();
            if ((await targetLocator.count()) === 0 || !(await targetLocator.isVisible().catch(() => false))) {
                continue;
            }
            const preSnapshot = await capturePreClickSnapshot(page, candidate.probeId);
            await targetLocator.scrollIntoViewIfNeeded({ timeout: 2000 });
            await targetLocator.click({ timeout: 2000 });
            await waitForDomSettle(page, { quietMs: 80, maxWaitMs: 280, waitForFonts: false });

            const postSnapshot = await capturePostClickSnapshot(page, candidate.probeId, preSnapshot.siblingOffsets);
            const stateInspection = await inspectPageState(page);
            const rawNewFindings = stateInspection.findings.filter((finding) => !baseFindingKeys.has(findingSignature(finding)));
            for (const message of postSnapshot.shiftIssues) {
                rawNewFindings.push({ kind: "disclosure-sibling-shift", message });
            }
            const newFindings = filterFindingsByRules(rawNewFindings, ignoreRuleSet);
            const filteredWarnings = filterFindingsByRules(stateInspection.warnings, ignoreRuleSet);

            const newErrors = runtimeErrors
                .slice(errorsBefore)
                .filter((runtimeError) => !shouldIgnoreRuntimeError(runtimeError, options.ignoreUrls));
            if (!ignoreDeadControls && !fingerprintsDiffer(preSnapshot.fingerprint, postSnapshot.fingerprint) && newErrors.length === 0) {
                deadControls.push(candidate.label);
            }

            let stateScreenshot = null;
            let stateScreenshotCrop = null;
            if (!options.noScreenshots && newFindings.length > 0) {
                const shotPath = buildStateScreenshotPath(screenshotsDirectory, viewport.name, candidate.label, stateIndex);
                const saved = await saveAnnotatedScreenshot(page, stateInspection.highlightBoxes, shotPath);
                stateScreenshot = saved.overview;
                stateScreenshotCrop = saved.crop;
            }

            const beforeOverlayState = {
                hadOverlayBefore: preSnapshot.hadOverlayBefore,
                floatingCountBefore: preSnapshot.floatingCountBefore,
                expandedBefore: preSnapshot.expandedBefore,
            };
            const afterOverlayState = {
                hasModalNow: postSnapshot.hasModalNow,
                floatingAfter: postSnapshot.floatingAfter,
                triggerAfter: postSnapshot.triggerAfter,
            };
            const dismissResult = await checkOverlayDismissal(
                page,
                candidate.probeId,
                candidate.label,
                beforeOverlayState,
                afterOverlayState
            );
            if (dismissResult.issues.length > 0 && !ignoreRuleSet.has("undismissible-popover")) {
                for (const message of dismissResult.issues) {
                    newFindings.push({ kind: "undismissible-popover", message });
                }
                if (!stateScreenshot && !options.noScreenshots) {
                    const combinedBoxes = [...dismissResult.stuckBoxes, ...stateInspection.highlightBoxes].slice(0, 20);
                    const shotPath = buildStateScreenshotPath(screenshotsDirectory, viewport.name, candidate.label, stateIndex);
                    const saved = await saveAnnotatedScreenshot(page, combinedBoxes, shotPath);
                    stateScreenshot = saved.overview;
                    stateScreenshotCrop = saved.crop;
                }
            }
            if (dismissResult.cleanupMode !== "none") {
                await cleanupStuckOverlay(page, candidate.probeId, dismissResult.cleanupMode);
            }

            if (newFindings.length > 0 || newErrors.length > 0) {
                stateResults.push({
                    state: candidate.label,
                    findings: newFindings,
                    findingsTotal: newFindings.length,
                    warningsTotal: filteredWarnings.length,
                    newErrors,
                    screenshot: stateScreenshot,
                    screenshotCrop: stateScreenshotCrop,
                });
            }
        } catch (error) {
            stateResults.push({
                state: candidate.label,
                clickError: error.message.split("\n")[0],
            });
        }
    }
    return { stateResults, deadControls };
}

async function probeViewport(browser, targetUrl, viewport, options, screenshotsDirectory) {
    const ignoreRuleSet = new Set(options.ignoreRules || []);
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    try {
        const page = await context.newPage();
        const runtimeErrors = [];
        page.on("pageerror", (error) => runtimeErrors.push({ kind: "page-error", message: error.message }));
        page.on("console", (message) => {
            if (message.type() === "error") {
                const locationUrl = message.location?.()?.url || "";
                runtimeErrors.push({ kind: "console-error", message: message.text(), url: locationUrl });
            }
        });
        page.on("response", (response) => {
            if (response.status() >= 400 && !response.url().endsWith("/favicon.ico")) {
                runtimeErrors.push({ kind: "http-error", status: response.status(), url: response.url() });
            }
        });

        await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
        await waitForPageReady(page, options);

        const rawBaseResult = await inspectPageState(page);
        const filteredBaseFindings = filterFindingsByRules(rawBaseResult.findings, ignoreRuleSet);
        const filteredBaseWarnings = filterFindingsByRules(rawBaseResult.warnings, ignoreRuleSet);
        const baseResult = {
            ...rawBaseResult,
            findings: filteredBaseFindings,
            findingsTotal: filteredBaseFindings.length,
            warnings: filteredBaseWarnings,
            warningsTotal: filteredBaseWarnings.length,
        };
        let baseScreenshot = null;
        let baseScreenshotCrop = null;
        if (!options.noScreenshots && baseResult.findingsTotal > 0) {
            const shotPath = path.join(screenshotsDirectory, `${viewport.name}-initial.png`);
            const saved = await saveAnnotatedScreenshot(page, baseResult.highlightBoxes, shotPath);
            baseScreenshot = saved.overview;
            baseScreenshotCrop = saved.crop;
        }

        const crawlResult = options.crawl
            ? await crawlInteractiveStates(page, options, rawBaseResult, runtimeErrors, viewport, screenshotsDirectory, ignoreRuleSet)
            : { stateResults: [], deadControls: [] };

        const filteredRuntimeErrors = runtimeErrors.filter(
            (runtimeError) => !shouldIgnoreRuntimeError(runtimeError, options.ignoreUrls)
        );

        return {
            viewport: viewport.name,
            runtimeErrors: filteredRuntimeErrors,
            base: {
                interactiveCount: baseResult.interactiveCount,
                findingsTotal: baseResult.findingsTotal,
                warningsTotal: baseResult.warningsTotal,
                findings: baseResult.findings,
                warnings: baseResult.warnings,
                screenshot: baseScreenshot,
                screenshotCrop: baseScreenshotCrop,
            },
            deadControls: crawlResult.deadControls,
            statesWithNewIssues: crawlResult.stateResults,
        };
    } finally {
        await context.close();
    }
}

async function runWithConcurrency(items, maxConcurrency, worker) {
    const results = new Array(items.length);
    let nextIndex = 0;
    const workerCount = Math.min(items.length, maxConcurrency);
    const runners = Array.from({ length: workerCount }, async () => {
        while (nextIndex < items.length) {
            const currentIndex = nextIndex;
            nextIndex += 1;
            results[currentIndex] = await worker(items[currentIndex], currentIndex);
        }
    });
    await Promise.all(runners);
    return results;
}

export async function runProbe(rawOptions) {
    const options = normalizeProbeOptions(rawOptions);
    const startedAt = Date.now();
    let staticServer = null;
    let ownsBrowser = false;
    let browser = options.browser;
    let targetUrl = options.url;
    let viewportReports = [];

    try {
        if (!targetUrl && options.file) {
            staticServer = await startStaticFileServer(options.file);
            targetUrl = staticServer.url;
        }
        if (!targetUrl) {
            throw new Error("Pass --url <url> or --file <html-path>.");
        }

        if (!browser) {
            options.onProgress?.("Launching browser...");
            const searchRoots = collectSearchRoots(options.file ? path.dirname(path.resolve(options.file)) : process.cwd());
            const playwright = loadPlaywright(searchRoots);
            browser = await launchBrowser(playwright);
            ownsBrowser = true;
        }

        const screenshotsDirectory =
            options.screenshotsDirectory || path.join(os.tmpdir(), `loupe-${Date.now()}`);

        options.onProgress?.(`Probing ${options.viewports.length} viewport(s)...`);
        let completedCount = 0;
        viewportReports = await runWithConcurrency(options.viewports, MAX_CONCURRENT_VIEWPORTS, async (viewport) => {
            const report = await probeViewport(browser, targetUrl, viewport, options, screenshotsDirectory);
            completedCount += 1;
            options.onProgress?.(`Probed ${completedCount}/${options.viewports.length} viewport(s)...`);
            return report;
        });
    } finally {
        if (ownsBrowser && browser) {
            await browser.close();
        }
        if (staticServer) {
            staticServer.close();
        }
    }

    const totalFindings = viewportReports.reduce(
        (sum, report) =>
            sum +
            report.runtimeErrors.length +
            report.base.findingsTotal +
            report.statesWithNewIssues.reduce((stateSum, state) => stateSum + (state.findingsTotal || 0) + (state.clickError ? 1 : 0), 0),
        0
    );
    const totalWarnings = viewportReports.reduce(
        (sum, report) => sum + report.base.warningsTotal + report.deadControls.length,
        0
    );

    return {
        url: targetUrl,
        durationMs: Date.now() - startedAt,
        totalFindings,
        totalWarnings,
        passed: totalFindings === 0 && (!options.strictWarnings || totalWarnings === 0),
        viewports: viewportReports,
    };
}

export async function runProbeBatch(targets, rawOptions = {}) {
    if (!Array.isArray(targets) || targets.length === 0) {
        throw new Error("Pass at least one target to runProbeBatch.");
    }
    const baseOptions = normalizeProbeOptions(rawOptions);
    const startedAt = Date.now();
    let ownsBrowser = false;
    let browser = baseOptions.browser;
    const results = [];

    try {
        if (!browser) {
            baseOptions.onProgress?.("Launching browser...");
            const firstFile = targets.find((target) => target.file)?.file;
            const searchRoots = collectSearchRoots(firstFile ? path.dirname(path.resolve(firstFile)) : process.cwd());
            const playwright = loadPlaywright(searchRoots);
            browser = await launchBrowser(playwright);
            ownsBrowser = true;
        }
        const sharedRootShots = baseOptions.screenshotsDirectory || "";
        for (let index = 0; index < targets.length; index += 1) {
            const target = targets[index];
            const label = target.url || target.file;
            baseOptions.onProgress?.(`Probing target ${index + 1}/${targets.length}: ${label}`);
            const targetShotsDir = sharedRootShots ? path.join(sharedRootShots, `target-${index + 1}`) : "";
            const result = await runProbe({
                ...baseOptions,
                url: target.url || "",
                file: target.file || "",
                screenshotsDirectory: targetShotsDir,
                browser,
                onProgress: null,
            });
            results.push(result);
        }
    } finally {
        if (ownsBrowser && browser) {
            await browser.close();
        }
    }

    const totalFindings = results.reduce((sum, item) => sum + item.totalFindings, 0);
    const totalWarnings = results.reduce((sum, item) => sum + item.totalWarnings, 0);
    return {
        passed: results.every((item) => item.passed),
        durationMs: Date.now() - startedAt,
        totalFindings,
        totalWarnings,
        targets: results,
    };
}
