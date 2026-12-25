import os from "node:os";
import path from "node:path";
import { runAxeAudit } from "./a11y.mjs";
import { collectSearchRoots, launchBrowser, loadPlaywright } from "./browser.mjs";
import { enrichFindingsWithCssBlame } from "./css-blame.mjs";
import { normalizeProbeOptions } from "./constants.mjs";
import {
    capturePostClickSnapshot,
    capturePreClickSnapshot,
    checkOverlayDismissal,
    cleanupStuckOverlay,
    collectCrawlCandidates,
    detectStaticCanvases,
    fingerprintsDiffer,
} from "./crawl.mjs";
import {
    compareBatchWithBaseline,
    compareProbeWithBaseline,
    findingSignature,
    loadBaselineFile,
    saveBaselineFile,
} from "./diff.mjs";
import { checkFocusVisibility } from "./focus.mjs";
import { inspectPageState } from "./inspect.mjs";
import { captureProofPack } from "./proof.mjs";
import { saveAnnotatedScreenshot } from "./screenshot.mjs";
import { startStaticFileServer } from "./server.mjs";
import { applyContentStress } from "./stress.mjs";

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
    const staticCanvasIndices = candidates.length > 0 ? await detectStaticCanvases(page) : [];

    for (let stateIndex = 0; stateIndex < candidates.length; stateIndex += 1) {
        const candidate = candidates[stateIndex];
        const errorsBefore = runtimeErrors.length;
        try {
            const targetLocator = page.locator(`[data-loupe-id="${candidate.probeId}"]`).first();
            if ((await targetLocator.count()) === 0 || !(await targetLocator.isVisible().catch(() => false))) {
                continue;
            }
            const preSnapshot = await capturePreClickSnapshot(page, candidate.probeId, staticCanvasIndices);
            await targetLocator.scrollIntoViewIfNeeded({ timeout: 2000 });
            await targetLocator.click({ timeout: 2000 });
            await waitForDomSettle(page, { quietMs: 80, maxWaitMs: 280, waitForFonts: false });

            const postSnapshot = await capturePostClickSnapshot(
                page,
                candidate.probeId,
                preSnapshot.siblingOffsets,
                staticCanvasIndices
            );
            const stateInspection = await inspectPageState(page, { slopCopy: Boolean(options.slopCopy) });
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
            const overlayHighlightBoxes = [];
            if (dismissResult.focusTrapFindings.length > 0 && !ignoreRuleSet.has("focus-trap")) {
                for (const finding of dismissResult.focusTrapFindings) {
                    newFindings.push(finding);
                }
                overlayHighlightBoxes.push(...dismissResult.focusTrapBoxes);
            }
            const dismissIssues = dismissResult.dismissIssues || dismissResult.issues || [];
            if (dismissIssues.length > 0 && !ignoreRuleSet.has("undismissible-popover")) {
                for (const message of dismissIssues) {
                    newFindings.push({ kind: "undismissible-popover", message });
                }
                overlayHighlightBoxes.push(...dismissResult.stuckBoxes);
            }
            if (overlayHighlightBoxes.length > 0 && !stateScreenshot && !options.noScreenshots) {
                const combinedBoxes = [...overlayHighlightBoxes, ...stateInspection.highlightBoxes].slice(0, 20);
                const shotPath = buildStateScreenshotPath(screenshotsDirectory, viewport.name, candidate.label, stateIndex);
                const saved = await saveAnnotatedScreenshot(page, combinedBoxes, shotPath);
                stateScreenshot = saved.overview;
                stateScreenshotCrop = saved.crop;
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
    const contextOptions = {
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: options.dpr || 1,
        hasTouch: Boolean(viewport.touch),
        ...(options.a11y ? { bypassCSP: true } : {}),
    };
    if (options.storageStatePath) {
        contextOptions.storageState = options.storageStatePath;
    }
    if (options.extraHTTPHeaders && Object.keys(options.extraHTTPHeaders).length > 0) {
        contextOptions.extraHTTPHeaders = options.extraHTTPHeaders;
    }
    const context = await browser.newContext(contextOptions);
    const HYDRATION_PATTERN =
        /Hydration failed because|Text content (?:did|does) not match|Expected server HTML to contain|There was an error while hydrating|react\.dev\/errors\/(?:418|419|422|423|425)|Minified React error #(?:418|419|422|423|425)\b|\[Vue warn\]: Hydration (?:node|children|class|style|attribute|text) mismatch|Hydration completed but contains mismatches|hydration_mismatch|hydration_html_changed|ERR_SVELTE_HYDRATION_MISMATCH|\bNG0500\b/i;

    try {
        const page = await context.newPage();
        const runtimeErrors = [];
        const earlyFindings = [];
        let hydrationReported = false;
        const reportedFailedResources = new Set();

        const recordHydrationMismatch = (text) => {
            if (hydrationReported || ignoreRuleSet.has("hydration-mismatch")) {
                return;
            }
            if (HYDRATION_PATTERN.test(text || "")) {
                hydrationReported = true;
                earlyFindings.push({
                    kind: "hydration-mismatch",
                    element: "document",
                    message: `SSR/client hydration mismatch: ${String(text).replace(/\s+/g, " ").trim().slice(0, 140)}`,
                });
            }
        };

        await page.addInitScript(() => {
            window.__loupeLayoutShifts = [];
            try {
                const observer = new PerformanceObserver((list) => {
                    for (const entry of list.getEntries()) {
                        if (entry.hadRecentInput) {
                            continue;
                        }
                        const sources = Array.isArray(entry.sources) ? entry.sources : [];
                        const firstNode = sources.find((item) => item && item.node)?.node;
                        const label = firstNode && firstNode.tagName
                            ? `${firstNode.tagName.toLowerCase()}${firstNode.id ? "#" + firstNode.id : ""}`
                            : "";
                        window.__loupeLayoutShifts.push({
                            value: entry.value,
                            startTime: entry.startTime,
                            source: label,
                        });
                    }
                });
                observer.observe({ type: "layout-shift", buffered: true });
            } catch {
                // Browser without layout-shift PerformanceObserver support.
            }
        }).catch(() => {});

        page.on("pageerror", (error) => {
            runtimeErrors.push({ kind: "page-error", message: error.message });
            recordHydrationMismatch(error.message);
        });
        page.on("console", (message) => {
            const type = message.type();
            if (type === "error") {
                const locationUrl = message.location?.()?.url || "";
                runtimeErrors.push({ kind: "console-error", message: message.text(), url: locationUrl });
                recordHydrationMismatch(message.text());
            } else if (type === "warning") {
                recordHydrationMismatch(message.text());
            }
        });
        page.on("requestfailed", (request) => {
            const failureText = request.failure()?.errorText || "";
            if (/ERR_ABORTED|NS_BINDING_ABORTED/i.test(failureText)) {
                return;
            }
            const resourceType = request.resourceType();
            const url = request.url();
            const key = `${resourceType}:${url}`;
            if (reportedFailedResources.has(key)) {
                return;
            }
            if (resourceType === "stylesheet" && !ignoreRuleSet.has("failed-stylesheet")) {
                reportedFailedResources.add(key);
                earlyFindings.push({
                    kind: "failed-stylesheet",
                    element: url,
                    message: `Stylesheet request failed (${failureText || "network error"}): ${url}`,
                });
            } else if (resourceType === "font" && !ignoreRuleSet.has("webfont-failure")) {
                reportedFailedResources.add(key);
                earlyFindings.push({
                    kind: "webfont-failure",
                    element: url,
                    message: `Webfont request failed (${failureText || "network error"}): ${url}`,
                });
            }
        });
        page.on("response", (response) => {
            const status = response.status();
            const url = response.url();
            if (status >= 400 && !url.endsWith("/favicon.ico")) {
                runtimeErrors.push({ kind: "http-error", status, url });
                const resourceType = response.request().resourceType();
                const key = `${resourceType}:${url}`;
                if (!reportedFailedResources.has(key)) {
                    if (resourceType === "stylesheet" && !ignoreRuleSet.has("failed-stylesheet")) {
                        reportedFailedResources.add(key);
                        earlyFindings.push({
                            kind: "failed-stylesheet",
                            element: url,
                            message: `Stylesheet returned HTTP ${status}: ${url}`,
                        });
                    } else if (resourceType === "font" && !ignoreRuleSet.has("webfont-failure")) {
                        reportedFailedResources.add(key);
                        earlyFindings.push({
                            kind: "webfont-failure",
                            element: url,
                            message: `Webfont returned HTTP ${status}: ${url}`,
                        });
                    }
                }
            }
        });

        await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
        await waitForPageReady(page, options);

        // Snapshot W3C session-window CLS before content stress or interactive crawl.
        const clsReport = ignoreRuleSet.has("layout-shift")
            ? null
            : await page.evaluate(() => {
                  const entries = Array.isArray(window.__loupeLayoutShifts) ? window.__loupeLayoutShifts : [];
                  if (entries.length === 0) {
                      return null;
                  }
                  let maxSession = 0;
                  let sessionValue = 0;
                  let firstStart = 0;
                  let prevStart = 0;
                  let topSource = "";
                  let maxEntry = 0;
                  for (const entry of entries) {
                      if (
                          sessionValue > 0 &&
                          entry.startTime - prevStart <= 1000 &&
                          entry.startTime - firstStart <= 5000
                      ) {
                          sessionValue += entry.value;
                      } else {
                          sessionValue = entry.value;
                          firstStart = entry.startTime;
                      }
                      prevStart = entry.startTime;
                      if (entry.value > maxEntry && entry.source) {
                          maxEntry = entry.value;
                          topSource = entry.source;
                      }
                      if (sessionValue > maxSession) {
                          maxSession = sessionValue;
                      }
                  }
                  return { cls: maxSession, topSource };
              }).catch(() => null);

        if (options.stress) {
            await applyContentStress(page, 1.5);
        }

        const rawBaseResult = await inspectPageState(page, { slopCopy: Boolean(options.slopCopy) });
        const filteredBaseFindings = filterFindingsByRules([...rawBaseResult.findings, ...earlyFindings], ignoreRuleSet);
        const filteredBaseWarnings = filterFindingsByRules(rawBaseResult.warnings, ignoreRuleSet);
        const baseResult = {
            ...rawBaseResult,
            findings: filteredBaseFindings,
            findingsTotal: filteredBaseFindings.length,
            warnings: filteredBaseWarnings,
            warningsTotal: filteredBaseWarnings.length,
        };
        if (clsReport && clsReport.cls >= 0.1) {
            const clsEntry = {
                kind: "layout-shift",
                element: clsReport.topSource || "document",
                message: `Cumulative Layout Shift ${clsReport.cls.toFixed(3)} exceeds ${clsReport.cls >= 0.25 ? "0.25 (poor)" : "0.10 (needs improvement)"}${clsReport.topSource ? ` (largest shift: ${clsReport.topSource})` : ""}`,
            };
            if (clsReport.cls >= 0.25) {
                baseResult.findings = [...baseResult.findings, clsEntry];
                baseResult.findingsTotal += 1;
            } else {
                baseResult.warnings = [...baseResult.warnings, clsEntry];
                baseResult.warningsTotal += 1;
            }
        }
        if (options.a11y) {
            const axeResult = await runAxeAudit(page, {
                ignoreRuleSet,
                searchRoots: collectSearchRoots(process.cwd()),
            });
            if (axeResult.findings.length > 0) {
                baseResult.findings = [...baseResult.findings, ...axeResult.findings];
                baseResult.findingsTotal += axeResult.findings.length;
                baseResult.highlightBoxes = [...(baseResult.highlightBoxes || []), ...axeResult.highlightBoxes].slice(0, 20);
            }
            if (axeResult.warnings.length > 0) {
                baseResult.warnings = [...baseResult.warnings, ...axeResult.warnings];
                baseResult.warningsTotal += axeResult.warnings.length;
            }
        }
        let baseScreenshot = null;
        let baseScreenshotCrop = null;
        if (!options.noScreenshots && baseResult.findingsTotal > 0) {
            const shotPath = path.join(screenshotsDirectory, `${viewport.name}-initial.png`);
            const saved = await saveAnnotatedScreenshot(page, baseResult.highlightBoxes, shotPath);
            baseScreenshot = saved.overview;
            baseScreenshotCrop = saved.crop;
        }

        if (!ignoreRuleSet.has("focus-visible") || !ignoreRuleSet.has("focus-obscured")) {
            const focusWarnings = await checkFocusVisibility(page);
            if (!ignoreRuleSet.has("focus-visible") && focusWarnings.length > 0) {
                baseResult.warnings = [...baseResult.warnings, ...focusWarnings];
                baseResult.warningsTotal += focusWarnings.length;
            }
            const obscuredFindings = Array.isArray(focusWarnings.obscuredFindings) ? focusWarnings.obscuredFindings : [];
            if (!ignoreRuleSet.has("focus-obscured") && obscuredFindings.length > 0) {
                baseResult.findings = [...baseResult.findings, ...obscuredFindings];
                baseResult.findingsTotal += obscuredFindings.length;
            }
        }

        // Lazy CDP CSS cascade attribution only on failing findings (0ms overhead on clean pages).
        if (baseResult.findings.length > 0) {
            await enrichFindingsWithCssBlame(context, page, baseResult.findings);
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
                metrics: baseResult.metrics,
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
    let proofManifest = null;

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

        if (options.proofDirectory) {
            options.onProgress?.("Capturing HiDPI proof pack...");
            proofManifest = await captureProofPack(browser, targetUrl, options);
        }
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

    const result = {
        url: targetUrl,
        durationMs: Date.now() - startedAt,
        stress: Boolean(options.stress),
        totalFindings,
        totalWarnings,
        passed: totalFindings === 0 && (!options.strictWarnings || totalWarnings === 0),
        viewports: viewportReports,
        ...(proofManifest ? { proof: proofManifest } : {}),
    };

    if (options.saveBaselinePath) {
        saveBaselineFile(options.saveBaselinePath, result);
    }
    if (options.baselinePath) {
        const baselineData = loadBaselineFile(options.baselinePath);
        const diff = compareProbeWithBaseline(result, baselineData, {
            baselinePath: options.baselinePath,
            strictWarnings: options.strictWarnings,
        });
        result.baseline = diff;
        result.passed = !diff.regressed;
    }

    return result;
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
                baselinePath: "",
                saveBaselinePath: "",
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
    const batchResult = {
        passed: results.every((item) => item.passed),
        durationMs: Date.now() - startedAt,
        stress: Boolean(baseOptions.stress),
        totalFindings,
        totalWarnings,
        targets: results,
    };

    if (baseOptions.saveBaselinePath) {
        saveBaselineFile(baseOptions.saveBaselinePath, batchResult);
    }
    if (baseOptions.baselinePath) {
        const baselineData = loadBaselineFile(baseOptions.baselinePath);
        const diff = compareBatchWithBaseline(batchResult, baselineData, {
            baselinePath: baseOptions.baselinePath,
            strictWarnings: baseOptions.strictWarnings,
        });
        batchResult.baseline = diff;
        batchResult.passed = !diff.regressed;
    }

    return batchResult;
}
