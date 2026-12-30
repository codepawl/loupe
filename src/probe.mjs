import os from "node:os";
import path from "node:path";
import { runAxeAudit } from "./a11y.mjs";
import { inferDesign } from "./design.mjs";
import { measureTextLoad, textLoadWarnings } from "./text-load.mjs";
import { collectSearchRoots, launchBrowser, loadPlaywright } from "./browser.mjs";
import { checkPlatformWebfontFallback, createCdpAuditSession } from "./cdp-audits.mjs";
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
import { checkHoverGeometryShift } from "./hover.mjs";
import { pathToFileURL } from "node:url";
import { setupRules, inspectRules, finalizeRules } from "./rules/runtime.mjs";
import { capturePanels, checkLoading, deepState } from "./state-probes.mjs";
import { checkGradientIcons } from "./icon-pixels.mjs";
import { probeInputs } from "./input-probe.mjs";
import { inspectPageState } from "./inspect.mjs";
import { runDualCapturePixelContrast } from "./pixel-contrast.mjs";
import { captureProofPack } from "./proof.mjs";
import { detectLoginWall } from "./routes.mjs";
import { saveAnnotatedScreenshot } from "./screenshot.mjs";
import { startStaticFileServer } from "./server.mjs";
import { applyContentStress } from "./stress.mjs";
import { extractBreakpointViewports } from "./sweep.mjs";
import { buildVlmHandoff } from "./vlm-handoff.mjs";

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
    const stateWarnings = [];
    const ignoreDeadControls = ignoreRuleSet.has("dead-control") || ignoreRuleSet.has("dead-controls");
    const baseFindingKeys = new Set(baseResult.findings.map(findingSignature));
    const seenWarnings = new Set(baseResult.warnings.map(findingSignature));
    const candidates = await collectCrawlCandidates(page, options.maxStates);
    const staticCanvasIndices = candidates.length > 0 ? await detectStaticCanvases(page) : [];

    for (let stateIndex = 0; stateIndex < candidates.length; stateIndex += 1) {
        const candidate = candidates[stateIndex];
        const errorsBefore = runtimeErrors.length;
        let panels, panel;
        try {
            const targetLocator = page.locator(`[data-loupe-id="${candidate.probeId}"]`).first();
            if ((await targetLocator.count()) === 0 || !(await targetLocator.isVisible().catch(() => false))) {
                continue;
            }
            panels = await page.evaluateHandle(capturePanels, options.deep);
            const preSnapshot = await capturePreClickSnapshot(page, candidate.probeId, staticCanvasIndices);
            await targetLocator.scrollIntoViewIfNeeded({ timeout: 2000 });
            await targetLocator.click({ timeout: 2000 });
            await waitForDomSettle(page, { quietMs: 80, maxWaitMs: 280, waitForFonts: false });

            const postSnapshot = await capturePostClickSnapshot(
                page,
                candidate.probeId,
                preSnapshot.siblingOffsets,
                staticCanvasIndices,
                {
                    triggerRectBefore: preSnapshot.triggerRectBefore,
                    scrollYBefore: preSnapshot.scrollYBefore,
                    urlBefore: preSnapshot.fingerprint?.url || "",
                }
            );
            panel = await panels.evaluateHandle(snapshot => snapshot.opened() || null);
            const stateInspection = await inspectPageState(page, {
                slopCopy: Boolean(options.slopCopy), state: "opened", overlay: panel.asElement(),
            });
            if (options.deep) {
                await deepState(page, stateInspection, ignoreRuleSet, options.pixelContrast !== false, panels);
                if (options.pixelContrast !== false && !ignoreRuleSet.has("invisible-icon")) {
                    stateInspection.warnings.push(...await checkGradientIcons(page, panels));
                }
            }
            await inspectRules(page, options.localRules, stateInspection, ignoreRuleSet, "opened");
            const rawNewFindings = stateInspection.findings.filter((finding) => !baseFindingKeys.has(findingSignature(finding)));
            for (const message of postSnapshot.shiftIssues) {
                rawNewFindings.push({ kind: "disclosure-sibling-shift", message });
            }
            if (postSnapshot.popoverCoversTrigger && !ignoreRuleSet.has("popover-covers-trigger")) {
                const cover = postSnapshot.popoverCoversTrigger;
                rawNewFindings.push({
                    kind: "popover-covers-trigger",
                    element: candidate.label,
                    box: cover.box,
                    message: `Opening "${candidate.label}" rendered ${cover.popover} over ${Math.round(cover.overlapRatio * 100)}% of the trigger control`,
                });
            }
            if (postSnapshot.triggerJumpPx >= 10 && !ignoreRuleSet.has("trigger-position-jump")) {
                stateWarnings.push({
                    kind: "trigger-position-jump",
                    element: candidate.label,
                    message: `Trigger "${candidate.label}" jumped ${postSnapshot.triggerJumpPx}px vertically after click`,
                });
            }
            const newFindings = filterFindingsByRules(rawNewFindings, ignoreRuleSet);
            if (newFindings.length) await enrichFindingsWithCssBlame(page.context(), page, newFindings);
            const filteredWarnings = filterFindingsByRules(stateInspection.warnings, ignoreRuleSet);
            for (const warning of filteredWarnings) {
                const key = findingSignature(warning);
                if (!seenWarnings.has(key)) {
                    seenWarnings.add(key);
                    stateWarnings.push({
                        ...warning,
                        message: `${warning.message} (after clicking "${candidate.label}")`,
                    });
                }
            }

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
            if (!dismissResult.issues.length && (postSnapshot.hasModalNow || panel.asElement()) &&
                !ignoreRuleSet.has("stuck-scroll-lock") && await panels.evaluate(snapshot => snapshot.locked())) {
                newFindings.push({
                    kind: "stuck-scroll-lock", element: "body", message: "Scrolling remains locked after dismissal",
                    evidence: { schemaVersion: 1, state: "dismissed", metric: "locked", value: 1, threshold: 1,
                        viewport: [viewport.width, viewport.height] },
                });
            }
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
        } finally {
            await panel?.dispose().catch(() => {});
            await panels?.dispose().catch(() => {});
        }
    }
    return { stateResults, deadControls, stateWarnings };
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
        const cdpAudit = await createCdpAuditSession(context, page, {
            ignoreRuleSet,
            ignoreUrls: options.ignoreUrls || [],
        });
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
            window.__loupeLongFrames = [];
            try {
                const loafObserver = new PerformanceObserver((list) => {
                    for (const entry of list.getEntries()) {
                        const forcedMs = Number(entry.forcedStyleAndLayoutDuration || 0);
                        if (entry.duration >= 100 && forcedMs >= 50) {
                            window.__loupeLongFrames.push({
                                duration: Math.round(entry.duration),
                                forcedStyleAndLayoutDuration: Math.round(forcedMs),
                            });
                        }
                    }
                });
                loafObserver.observe({ type: "long-animation-frame", buffered: true });
            } catch {
                // Browser without long-animation-frame PerformanceObserver support.
            }
            window.__loupeLoadTimeline = { samples: [], stopped: false };
            try {
                const timelineState = window.__loupeLoadTimeline;
                const emptyStatePattern =
                    /\b(no\s+(?:messages|items|orders|results|data|records|bookings|shipments|notifications|files|entries|tasks|projects)\s+yet|nothing\s+here\s*(?:yet)?|no\s+results\s*(?:found)?|empty\s+inbox|nothing\s+to\s+show)\b/i;
                const skeletonSelector =
                    '[aria-busy="true"], [data-skeleton], [class*="skeleton" i], [class*="shimmer" i], [class*="animate-pulse" i]';
                let sampleTimer = null;
                let timelineObserver = null;
                const isNodeVisible = (node) => {
                    if (!node || typeof node.getBoundingClientRect !== "function") {
                        return false;
                    }
                    if (node.closest('[hidden], [aria-hidden="true"]')) {
                        return false;
                    }
                    const nodeStyle = getComputedStyle(node);
                    if (nodeStyle.display === "none" || nodeStyle.visibility === "hidden" || parseFloat(nodeStyle.opacity) === 0) {
                        return false;
                    }
                    const nodeRect = node.getBoundingClientRect();
                    return nodeRect.width >= 12 && nodeRect.height >= 8;
                };
                const takeSample = () => {
                    if (timelineState.samples.length >= 30) {
                        return null;
                    }
                    const scope = document.querySelector('main, [role="main"]') || document.body;
                    if (!scope) {
                        return null;
                    }
                    const rawText = (scope.innerText || "").trim();
                    const textLen = rawText.length;
                    const emptyMatch = textLen <= 220 ? emptyStatePattern.exec(rawText) : null;
                    const emptyPhrase = emptyMatch ? emptyMatch[0] : "";
                    const candidateSkeletons = [...scope.querySelectorAll(skeletonSelector)].filter((node) => {
                        if (!isNodeVisible(node)) {
                            return false;
                        }
                        const classNameText = String(node.className || "");
                        if (/animate-pulse/i.test(classNameText) && !/skeleton|shimmer/i.test(classNameText) && !node.hasAttribute("data-skeleton") && node.getAttribute("aria-busy") !== "true") {
                            if ((node.textContent || "").trim().length > 0) {
                                return false;
                            }
                        }
                        return true;
                    });
                    let skeleton = null;
                    if (candidateSkeletons.length > 0) {
                        const skeletonRects = candidateSkeletons
                            .filter((node) => !candidateSkeletons.some((other) => other !== node && other.contains(node)))
                            .map((node) => node.getBoundingClientRect());
                        const measuredRects = skeletonRects.length > 0
                            ? skeletonRects
                            : candidateSkeletons.map((node) => node.getBoundingClientRect());
                        let maxCols = 1;
                        for (let firstIndex = 0; firstIndex < measuredRects.length; firstIndex += 1) {
                            const rowBase = measuredRects[firstIndex];
                            const columnLefts = [];
                            for (let secondIndex = 0; secondIndex < measuredRects.length; secondIndex += 1) {
                                const peerRect = measuredRects[secondIndex];
                                if (Math.abs(peerRect.top - rowBase.top) > 24) {
                                    continue;
                                }
                                if (!columnLefts.some((existingLeft) => Math.abs(existingLeft - peerRect.left) < 20)) {
                                    columnLefts.push(peerRect.left);
                                }
                            }
                            if (columnLefts.length > maxCols) {
                                maxCols = columnLefts.length;
                            }
                        }
                        skeleton = {
                            count: measuredRects.length,
                            cols: maxCols,
                            shape: maxCols >= 2 ? "grid" : "list",
                        };
                    }
                    let itemCount = 0;
                    for (const item of scope.querySelectorAll('li, tr, article, [role="listitem"]')) {
                        if (isNodeVisible(item)) {
                            itemCount += 1;
                        }
                    }
                    const sample = {
                        time: Math.round(performance.now()),
                        textLen,
                        emptyPhrase,
                        skeleton,
                        itemCount,
                    };
                    const lastSample = timelineState.samples[timelineState.samples.length - 1];
                    const changed =
                        !lastSample ||
                        lastSample.emptyPhrase !== sample.emptyPhrase ||
                        (lastSample.skeleton ? lastSample.skeleton.shape : "") !== (sample.skeleton ? sample.skeleton.shape : "") ||
                        Math.abs(lastSample.textLen - sample.textLen) >= 40 ||
                        lastSample.itemCount !== sample.itemCount;
                    if (changed) {
                        timelineState.samples.push(sample);
                    }
                    return sample;
                };
                const stopTimeline = () => {
                    if (timelineState.stopped) {
                        return;
                    }
                    timelineState.stopped = true;
                    if (sampleTimer) {
                        clearTimeout(sampleTimer);
                        sampleTimer = null;
                    }
                    if (timelineObserver) {
                        timelineObserver.disconnect();
                        timelineObserver = null;
                    }
                    takeSample();
                };
                const scheduleSample = () => {
                    if (timelineState.stopped || sampleTimer) {
                        return;
                    }
                    sampleTimer = setTimeout(() => {
                        sampleTimer = null;
                        if (!timelineState.stopped) {
                            takeSample();
                        }
                    }, 70);
                };
                timelineState.stop = stopTimeline;
                timelineState.sampleNow = takeSample;
                const startObserver = () => {
                    if (timelineState.stopped) {
                        return;
                    }
                    takeSample();
                    requestAnimationFrame(() => {
                        if (!timelineState.stopped) {
                            takeSample();
                        }
                    });
                    if (document.documentElement && typeof MutationObserver === "function") {
                        timelineObserver = new MutationObserver(scheduleSample);
                        timelineObserver.observe(document.documentElement, {
                            childList: true,
                            subtree: true,
                            attributes: true,
                            attributeFilter: ["class", "hidden", "aria-busy", "style"],
                        });
                    }
                };
                if (document.readyState === "loading") {
                    document.addEventListener("DOMContentLoaded", startObserver, { once: true });
                } else {
                    startObserver();
                }
                setTimeout(stopTimeline, 3000);
            } catch {
                // Keep probe resilient if load timeline observer fails.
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

        const rawBaseResult = await inspectPageState(page, { slopCopy: Boolean(options.slopCopy), scroll: true });
        const design = options.inferDesign ? await page.evaluate(inferDesign) : null;
        if (design) rawBaseResult.warnings.push(...design.warnings);
        const textLoad = await page.evaluate(measureTextLoad).catch(() => null);
        if (options.textLoad && textLoad && !ignoreRuleSet.has("text-load")) {
            rawBaseResult.warnings.push(...textLoadWarnings(textLoad));
        }
        if (!ignoreRuleSet.has("stuck-loading-state")) {
            const loading = await checkLoading(page);
            if (loading) rawBaseResult.warnings.push(loading);
        }
        if (options.deep && options.pixelContrast !== false && !ignoreRuleSet.has("invisible-icon")) {
            rawBaseResult.warnings.push(...await checkGradientIcons(page));
        }
        if (options.probeInputs) {
            const input = await probeInputs(browser, targetUrl, viewport);
            rawBaseResult.findings.push(...input.findings);
            rawBaseResult.warnings.push(...input.warnings);
        }
        await inspectRules(page, options.localRules, rawBaseResult, ignoreRuleSet);
        const auditFindings = [...cdpAudit.findings];
        const auditWarnings = [...cdpAudit.warnings];
        const filteredBaseFindings = filterFindingsByRules(
            [...rawBaseResult.findings, ...earlyFindings, ...auditFindings],
            ignoreRuleSet
        );
        const filteredBaseWarnings = filterFindingsByRules(
            [...rawBaseResult.warnings, ...auditWarnings],
            ignoreRuleSet
        );
        const baseResult = {
            ...rawBaseResult,
            findings: filteredBaseFindings,
            findingsTotal: filteredBaseFindings.length,
            warnings: filteredBaseWarnings,
            warningsTotal: filteredBaseWarnings.length,
        };
        if (!ignoreRuleSet.has("long-animation-frame")) {
            const longFrames = await page
                .evaluate(() => (Array.isArray(window.__loupeLongFrames) ? window.__loupeLongFrames : []))
                .catch(() => []);
            if (longFrames.length > 0) {
                const worst = longFrames.reduce((best, entry) =>
                    entry.forcedStyleAndLayoutDuration > best.forcedStyleAndLayoutDuration ? entry : best
                );
                baseResult.warnings = [
                    ...baseResult.warnings,
                    {
                        kind: "long-animation-frame",
                        element: "document",
                        message: `Long animation frame ${worst.duration}ms with forcedStyleAndLayoutDuration=${worst.forcedStyleAndLayoutDuration}ms`,
                    },
                ];
                baseResult.warningsTotal += 1;
            }
        }
        if (!ignoreRuleSet.has("reduced-motion-ignored")) {
            const runningMotionCount = await page
                .evaluate(() => {
                    if (typeof document.getAnimations !== "function") {
                        return 0;
                    }
                    let count = 0;
                    for (const animation of document.getAnimations()) {
                        if (animation.playState !== "running") {
                            continue;
                        }
                        if (typeof CSSTransition !== "undefined" && animation instanceof CSSTransition) {
                            continue;
                        }
                        const timing = animation.effect?.getComputedTiming?.() || {};
                        const isLong = timing.iterations === Infinity || Number(timing.duration || 0) >= 1000;
                        if (!isLong) {
                            continue;
                        }
                        const target = animation.effect?.target;
                        if (target && target.getBoundingClientRect) {
                            const rect = target.getBoundingClientRect();
                            if (rect.width > 0 && rect.height > 0) {
                                count += 1;
                            }
                        }
                    }
                    return count;
                })
                .catch(() => 0);
            if (runningMotionCount > 0) {
                await page.emulateMedia({ reducedMotion: "reduce" }).catch(() => {});
                const stillRunning = await page
                    .evaluate(async () => {
                        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                        let count = 0;
                        for (const animation of document.getAnimations()) {
                            if (animation.playState !== "running") {
                                continue;
                            }
                            if (typeof CSSTransition !== "undefined" && animation instanceof CSSTransition) {
                                continue;
                            }
                            const timing = animation.effect?.getComputedTiming?.() || {};
                            const isLong = timing.iterations === Infinity || Number(timing.duration || 0) >= 1000;
                            if (isLong && (animation.playbackRate === undefined || animation.playbackRate > 0)) {
                                count += 1;
                            }
                        }
                        return count;
                    })
                    .catch(() => 0);
                await page.emulateMedia({ reducedMotion: "no-preference" }).catch(() => {});
                if (stillRunning > 0) {
                    baseResult.warnings = [
                        ...baseResult.warnings,
                        {
                            kind: "reduced-motion-ignored",
                            element: "document",
                            message: `${stillRunning} active CSS animation(s) kept running under prefers-reduced-motion: reduce`,
                        },
                    ];
                    baseResult.warningsTotal += 1;
                }
            }
        }
        if (options.pixelContrast !== false && !ignoreRuleSet.has("pixel-contrast")) {
            const pixelResult = await runDualCapturePixelContrast(page, ignoreRuleSet);
            if (pixelResult.findings.length > 0) {
                baseResult.findings = [...baseResult.findings, ...pixelResult.findings];
                baseResult.findingsTotal += pixelResult.findings.length;
                baseResult.highlightBoxes = [...(baseResult.highlightBoxes || []), ...pixelResult.highlightBoxes].slice(0, 20);
            }
            if (pixelResult.warnings.length > 0) {
                baseResult.warnings = [...baseResult.warnings, ...pixelResult.warnings];
                baseResult.warningsTotal += pixelResult.warnings.length;
            }
        }
        if (!ignoreRuleSet.has("webfont-fallback")) {
            const fallbackWarnings = await checkPlatformWebfontFallback(cdpAudit, page, ignoreRuleSet);
            if (fallbackWarnings.length > 0) {
                baseResult.warnings = [...baseResult.warnings, ...fallbackWarnings];
                baseResult.warningsTotal += fallbackWarnings.length;
            }
        }
        if (!ignoreRuleSet.has("login-wall")) {
            const wall = await detectLoginWall(page, targetUrl, { hasStorageState: Boolean(options.storageStatePath) });
            if (wall.isLoginWall) {
                baseResult.warnings = [
                    ...baseResult.warnings,
                    {
                        kind: "login-wall",
                        element: "document",
                        message: wall.reason,
                    },
                ];
                baseResult.warningsTotal += 1;
            }
        }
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
        if (!ignoreRuleSet.has("premature-empty-state-flash") || !ignoreRuleSet.has("skeleton-thrash")) {
            const timelineReport = await page
                .evaluate(() => {
                    const timelineState = window.__loupeLoadTimeline;
                    if (!timelineState) {
                        return null;
                    }
                    if (typeof timelineState.stop === "function") {
                        timelineState.stop();
                    }
                    const settled = typeof timelineState.sampleNow === "function"
                        ? timelineState.sampleNow()
                        : timelineState.samples[timelineState.samples.length - 1] || null;
                    const ignoredEmpty = Boolean(
                        document.querySelector('[data-loupe-ignore*="premature-empty-state-flash"], [data-loupe-ignore="*"]')
                    );
                    const ignoredSkeleton = Boolean(
                        document.querySelector('[data-loupe-ignore*="skeleton-thrash"], [data-loupe-ignore="*"]')
                    );
                    return {
                        samples: Array.isArray(timelineState.samples) ? timelineState.samples : [],
                        settled,
                        ignoredEmpty,
                        ignoredSkeleton,
                    };
                })
                .catch(() => null);
            if (timelineReport && timelineReport.settled && timelineReport.samples.length >= 2) {
                const { samples, settled, ignoredEmpty, ignoredSkeleton } = timelineReport;
                if (!ignoreRuleSet.has("premature-empty-state-flash") && !ignoredEmpty && !settled.emptyPhrase) {
                    const flashSample = samples.find(
                        (sample) =>
                            Boolean(sample.emptyPhrase) &&
                            (settled.textLen >= sample.textLen + 80 || settled.itemCount >= 2)
                    );
                    if (flashSample) {
                        baseResult.warnings = [
                            ...baseResult.warnings,
                            {
                                kind: "premature-empty-state-flash",
                                element: "main",
                                message: `Premature empty state ("${flashSample.emptyPhrase}") flashed during load before real content rendered`,
                            },
                        ];
                        baseResult.warningsTotal += 1;
                    }
                }
                if (!ignoreRuleSet.has("skeleton-thrash") && !ignoredSkeleton) {
                    const phases = [];
                    for (const sample of samples) {
                        let phase = "content";
                        if (sample.skeleton) {
                            phase = `skeleton:${sample.skeleton.shape}`;
                        } else if (sample.emptyPhrase) {
                            phase = "empty";
                        } else if (sample.textLen === 0 && sample.itemCount === 0) {
                            phase = "blank";
                        }
                        if (phases[phases.length - 1] !== phase) {
                            phases.push(phase);
                        }
                    }
                    const skeletonPhaseIndices = [];
                    const skeletonShapes = new Set();
                    phases.forEach((phase, index) => {
                        if (phase.startsWith("skeleton:")) {
                            skeletonPhaseIndices.push(index);
                            skeletonShapes.add(phase);
                        }
                    });
                    const hasNonAdjacentSkeletons =
                        skeletonPhaseIndices.length >= 2 &&
                        skeletonPhaseIndices[skeletonPhaseIndices.length - 1] - skeletonPhaseIndices[0] >= 2;
                    const hasShapeFlip = skeletonShapes.size >= 2;
                    if (!settled.skeleton && (hasNonAdjacentSkeletons || hasShapeFlip)) {
                        const phaseSummary = phases.join(" -> ");
                        baseResult.warnings = [
                            ...baseResult.warnings,
                            {
                                kind: "skeleton-thrash",
                                element: "main",
                                message: `Loading state thrashed across multiple skeleton phases (${phaseSummary}) before content settled`,
                            },
                        ];
                        baseResult.warningsTotal += 1;
                    }
                }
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

        const hoverWarnings = await checkHoverGeometryShift(page, viewport, ignoreRuleSet);
        if (hoverWarnings.length > 0) {
            baseResult.warnings = [...baseResult.warnings, ...hoverWarnings];
            baseResult.warningsTotal += hoverWarnings.length;
        }

        // Lazy CDP CSS cascade attribution only on failing findings (0ms overhead on clean pages).
        if (baseResult.findings.length > 0) {
            await enrichFindingsWithCssBlame(context, page, baseResult.findings);
        }

        const crawlResult = options.crawl
            ? await crawlInteractiveStates(page, options, baseResult, runtimeErrors, viewport, screenshotsDirectory, ignoreRuleSet)
            : { stateResults: [], deadControls: [], stateWarnings: [] };
        if (Array.isArray(crawlResult.stateWarnings) && crawlResult.stateWarnings.length > 0) {
            baseResult.warnings = [...baseResult.warnings, ...crawlResult.stateWarnings];
            baseResult.warningsTotal += crawlResult.stateWarnings.length;
        }

        const filteredRuntimeErrors = runtimeErrors.filter(
            (runtimeError) => !shouldIgnoreRuntimeError(runtimeError, options.ignoreUrls)
        );

        const extractedSweepViewports = options.collectSweep
            ? await extractBreakpointViewports(page, {
                  maxWidths: typeof options.sweep === "number" ? options.sweep : 6,
                  existingViewports: options.viewports,
              })
            : [];
        await cdpAudit.dispose();

        return {
            viewport: viewport.name,
            runtimeErrors: filteredRuntimeErrors,
            base: {
                interactiveCount: baseResult.interactiveCount,
                metrics: baseResult.metrics,
                ...(design ? {designProfiles:design.profiles} : {}),
                ...(textLoad ? { textLoad } : {}),
                findingsTotal: baseResult.findingsTotal,
                warningsTotal: baseResult.warningsTotal,
                findings: baseResult.findings,
                warnings: baseResult.warnings,
                screenshot: baseScreenshot,
                screenshotCrop: baseScreenshotCrop,
            },
            deadControls: crawlResult.deadControls,
            statesWithNewIssues: crawlResult.stateResults,
            ...(extractedSweepViewports.length > 0 ? { sweepViewports: extractedSweepViewports } : {}),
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
    options.localRules = setupRules(options);
    const startedAt = Date.now();
    let staticServer = null;
    let ownsBrowser = false;
    let browser = options.browser;
    let targetUrl = options.url;
    let viewportReports = [];
    let sweepViewportsUsed = [];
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
        viewportReports = await runWithConcurrency(options.viewports, MAX_CONCURRENT_VIEWPORTS, async (viewport, index) => {
            const report = await probeViewport(
                browser,
                targetUrl,
                viewport,
                { ...options, collectSweep: Boolean(options.sweep) && index === 0 },
                screenshotsDirectory
            );
            completedCount += 1;
            options.onProgress?.(`Probed ${completedCount}/${options.viewports.length} viewport(s)...`);
            return report;
        });

        if (options.sweep) {
            const discovered = viewportReports[0]?.sweepViewports || [];
            sweepViewportsUsed = discovered;
            for (const report of viewportReports) {
                delete report.sweepViewports;
            }
            if (discovered.length > 0) {
                options.onProgress?.(`Sweeping ${discovered.length} @media edge viewport(s)...`);
                const sweepReports = await runWithConcurrency(discovered, MAX_CONCURRENT_VIEWPORTS, async (viewport) => {
                    return probeViewport(
                        browser,
                        targetUrl,
                        viewport,
                        { ...options, crawl: false, collectSweep: false },
                        screenshotsDirectory
                    );
                });
                viewportReports = [...viewportReports, ...sweepReports];
            }
        }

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

    const ignoreRuleSet = new Set(options.ignoreRules || []);
    if (!ignoreRuleSet.has("main-content-collapsed") && viewportReports.length >= 2) {
        const widthByName = new Map();
        for (const viewport of [...options.viewports, ...sweepViewportsUsed]) {
            widthByName.set(viewport.name, viewport.width);
        }
        const wideMainVisible = viewportReports.some((report) => {
            const width = widthByName.get(report.viewport) || 0;
            const pane = report.base?.metrics?.mainPane;
            return width >= 1024 && pane && pane.present && pane.visible && pane.width >= 320;
        });
        if (wideMainVisible) {
            for (const report of viewportReports) {
                const width = widthByName.get(report.viewport) || 0;
                const pane = report.base?.metrics?.mainPane;
                if (width > 0 && width < 1024 && pane && pane.present && pane.otherPaneVisible && (!pane.visible || pane.width < 160)) {
                    report.base.findings = [
                        ...report.base.findings,
                        {
                            kind: "main-content-collapsed",
                            element: "main",
                            message: `Main content collapsed (${pane.visible ? `${pane.width}px wide` : "hidden"}) at ${width}px while secondary panel remains visible`,
                        },
                    ];
                    report.base.findingsTotal += 1;
                }
            }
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
        ...(sweepViewportsUsed.length > 0 ? { sweepViewports: sweepViewportsUsed } : {}),
        ...(proofManifest ? { proof: proofManifest } : {}),
    };

    finalizeRules(options.localRules, options.file ? pathToFileURL(path.resolve(options.file)).href : targetUrl, result.passed, options.ignoreRules);
    if (options.vlmHandoff || (options.proofDirectory && proofManifest)) {
        result.vlmHandoff = buildVlmHandoff(result, {
            tasteBankDir: options.tasteBankDir || "",
        });
    }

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
