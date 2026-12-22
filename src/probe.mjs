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

async function crawlInteractiveStates(page, options, baseResult, runtimeErrors, viewport, screenshotsDirectory) {
    const stateResults = [];
    const deadControls = [];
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
            const newFindings = stateInspection.findings.filter((finding) => !baseFindingKeys.has(findingSignature(finding)));
            for (const message of postSnapshot.shiftIssues) {
                newFindings.push({ kind: "disclosure-sibling-shift", message });
            }

            const newErrors = runtimeErrors.slice(errorsBefore);
            if (!fingerprintsDiffer(preSnapshot.fingerprint, postSnapshot.fingerprint) && newErrors.length === 0) {
                deadControls.push(candidate.label);
            }

            let stateScreenshot = null;
            if (!options.noScreenshots && newFindings.length > 0) {
                stateScreenshot = buildStateScreenshotPath(screenshotsDirectory, viewport.name, candidate.label, stateIndex);
                await saveAnnotatedScreenshot(page, stateInspection.highlightBoxes, stateScreenshot);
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
            if (dismissResult.issues.length > 0) {
                for (const message of dismissResult.issues) {
                    newFindings.push({ kind: "undismissible-popover", message });
                }
                if (!stateScreenshot && !options.noScreenshots) {
                    const combinedBoxes = [...dismissResult.stuckBoxes, ...stateInspection.highlightBoxes].slice(0, 20);
                    stateScreenshot = buildStateScreenshotPath(screenshotsDirectory, viewport.name, candidate.label, stateIndex);
                    await saveAnnotatedScreenshot(page, combinedBoxes, stateScreenshot);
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
                    warningsTotal: stateInspection.warningsTotal,
                    newErrors,
                    screenshot: stateScreenshot,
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
    const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
    try {
        const page = await context.newPage();
        const runtimeErrors = [];
        page.on("pageerror", (error) => runtimeErrors.push({ kind: "page-error", message: error.message }));
        page.on("console", (message) => {
            if (message.type() === "error") {
                runtimeErrors.push({ kind: "console-error", message: message.text() });
            }
        });
        page.on("response", (response) => {
            if (response.status() >= 400 && !response.url().endsWith("/favicon.ico")) {
                runtimeErrors.push({ kind: "http-error", status: response.status(), url: response.url() });
            }
        });

        await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
        await waitForPageReady(page, options);

        const baseResult = await inspectPageState(page);
        let baseScreenshot = null;
        if (!options.noScreenshots && baseResult.findingsTotal > 0) {
            baseScreenshot = path.join(screenshotsDirectory, `${viewport.name}-initial.png`);
            await saveAnnotatedScreenshot(page, baseResult.highlightBoxes, baseScreenshot);
        }

        const crawlResult = options.crawl
            ? await crawlInteractiveStates(page, options, baseResult, runtimeErrors, viewport, screenshotsDirectory)
            : { stateResults: [], deadControls: [] };

        return {
            viewport: viewport.name,
            runtimeErrors,
            base: {
                interactiveCount: baseResult.interactiveCount,
                findingsTotal: baseResult.findingsTotal,
                warningsTotal: baseResult.warningsTotal,
                findings: baseResult.findings,
                warnings: baseResult.warnings,
                screenshot: baseScreenshot,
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
