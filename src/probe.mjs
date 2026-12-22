import os from "node:os";
import path from "node:path";
import { collectSearchRoots, launchBrowser, loadPlaywright } from "./browser.mjs";
import {
    collectCrawlCandidates,
    fingerprintsDiffer,
    hasOpenOverlay,
    measureSiblingOffsetsBefore,
    measureSiblingShiftIssues,
    readPageFingerprint,
    readTriggerExpandedState,
    snapshotFloatingSurfaces,
    verifyAndDismissOverlay,
} from "./crawl.mjs";
import { inspectPageState } from "./inspect.mjs";
import { saveAnnotatedScreenshot } from "./screenshot.mjs";
import { startStaticFileServer } from "./server.mjs";

async function crawlInteractiveStates(page, options, baseResult, runtimeErrors, viewport, screenshotsDirectory) {
    const stateResults = [];
    const deadControls = [];
    const candidates = await collectCrawlCandidates(page, options.maxStates);
    for (let stateIndex = 0; stateIndex < candidates.length; stateIndex += 1) {
        const candidate = candidates[stateIndex];
        const before = await readPageFingerprint(page);
        const errorsBefore = runtimeErrors.length;
        const siblingOffsetsBefore = await measureSiblingOffsetsBefore(page, candidate.probeId);
        try {
            const targetLocator = page.locator(`[data-loupe-id="${candidate.probeId}"]`).first();
            if ((await targetLocator.count()) === 0 || !(await targetLocator.isVisible().catch(() => false))) {
                continue;
            }
            const beforeOverlayState = {
                hadOverlayBefore: await hasOpenOverlay(page),
                floatingCountBefore: (await snapshotFloatingSurfaces(page)).length,
                expandedBefore: (await readTriggerExpandedState(page, candidate.probeId)).expanded,
            };
            await targetLocator.scrollIntoViewIfNeeded({ timeout: 2000 });
            await targetLocator.click({ timeout: 2000 });
            await page.waitForTimeout(250);
            const after = await readPageFingerprint(page);
            const stateInspection = await inspectPageState(page);
            const shiftIssues = await measureSiblingShiftIssues(page, candidate.probeId, siblingOffsetsBefore);
            if (shiftIssues.length > 0) {
                for (const message of shiftIssues) {
                    stateInspection.findings.push({ kind: "disclosure-sibling-shift", message });
                }
                stateInspection.findingsTotal += shiftIssues.length;
            }
            const newErrors = runtimeErrors.slice(errorsBefore);
            if (!fingerprintsDiffer(before, after) && newErrors.length === 0) {
                deadControls.push(candidate.label);
            }
            let stateScreenshot = null;
            if (stateInspection.findingsTotal > baseResult.findingsTotal && stateInspection.findingsTotal > 0) {
                const safeSlug = candidate.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || `state-${stateIndex}`;
                stateScreenshot = path.join(screenshotsDirectory, `${viewport.name}-${safeSlug}.png`);
                await saveAnnotatedScreenshot(page, stateInspection.highlightBoxes, stateScreenshot);
            }
            const dismissIssues = await verifyAndDismissOverlay(page, candidate.probeId, candidate.label, beforeOverlayState);
            if (dismissIssues.length > 0) {
                for (const message of dismissIssues) {
                    stateInspection.findings.push({ kind: "undismissible-popover", message });
                }
                stateInspection.findingsTotal += dismissIssues.length;
                if (!stateScreenshot) {
                    const safeSlug = candidate.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || `state-${stateIndex}`;
                    stateScreenshot = path.join(screenshotsDirectory, `${viewport.name}-${safeSlug}.png`);
                    await saveAnnotatedScreenshot(page, stateInspection.highlightBoxes, stateScreenshot);
                }
            }
            if (stateInspection.findingsTotal > baseResult.findingsTotal || newErrors.length > 0 || dismissIssues.length > 0) {
                stateResults.push({
                    state: candidate.label,
                    findings: stateInspection.findings,
                    findingsTotal: stateInspection.findingsTotal,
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

export async function runProbe(options) {
    let staticServer = null;
    let browser = null;
    let targetUrl = options.url;
    const viewportReports = [];
    try {
        if (!targetUrl && options.file) {
            staticServer = await startStaticFileServer(options.file);
            targetUrl = staticServer.url;
        }
        if (!targetUrl) {
            throw new Error("Pass --url <url> or --file <html-path>.");
        }

        const searchRoots = collectSearchRoots(options.file ? path.dirname(path.resolve(options.file)) : process.cwd());
        const playwright = loadPlaywright(searchRoots);
        browser = await launchBrowser(playwright);

        const screenshotsDirectory =
            options.screenshotsDirectory || path.join(os.tmpdir(), `loupe-${Date.now()}`);
        for (const viewport of options.viewports) {
            const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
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
            if (options.readyExpression) {
                await page.waitForFunction(options.readyExpression, { timeout: 25000 });
            } else {
                await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
            }
            if (options.waitMilliseconds > 0) {
                await page.waitForTimeout(options.waitMilliseconds);
            }

            const baseResult = await inspectPageState(page);
            let baseScreenshot = null;
            if (baseResult.findingsTotal > 0) {
                baseScreenshot = path.join(screenshotsDirectory, `${viewport.name}-initial.png`);
                await saveAnnotatedScreenshot(page, baseResult.highlightBoxes, baseScreenshot);
            }

            const crawlResult = options.crawl
                ? await crawlInteractiveStates(page, options, baseResult, runtimeErrors, viewport, screenshotsDirectory)
                : { stateResults: [], deadControls: [] };

            viewportReports.push({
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
            });
            await context.close();
        }
    } finally {
        if (browser) {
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
        totalFindings,
        totalWarnings,
        passed: totalFindings === 0 && (!options.strictWarnings || totalWarnings === 0),
        viewports: viewportReports,
    };
}
