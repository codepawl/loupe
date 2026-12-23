import fs from "node:fs";
import path from "node:path";

export const BASELINE_BLOAT_THRESHOLDS = Object.freeze({
    chromeHeightDeltaPx: 32,
    chromeHeightRatio: 1.25,
    buttonDelta: 5,
    buttonRatio: 1.35,
    pillDelta: 4,
    minPillsAfter: 5,
});

export function findingSignature(finding) {
    if (
        finding.kind === "overlap" ||
        finding.kind === "surface-overlap" ||
        finding.kind === "text-occluded" ||
        finding.kind === "text-collision"
    ) {
        return `${finding.kind}|${finding.first || ""}|${finding.second || ""}`;
    }
    return `${finding.kind}|${finding.element || ""}|${finding.message || finding.src || (finding.sides || []).join(",")}`;
}

export function warningSignature(warning) {
    return `${warning.kind}|${warning.element || ""}|${warning.message || warning.size || ""}`;
}

export function runtimeErrorSignature(runtimeError) {
    return `${runtimeError.kind}|${runtimeError.status || ""}|${runtimeError.url || ""}|${runtimeError.message || ""}`;
}

function collectViewportFindingKeys(viewportReport) {
    const keys = new Set();
    for (const runtimeError of viewportReport?.runtimeErrors || []) {
        keys.add(runtimeErrorSignature(runtimeError));
    }
    for (const finding of viewportReport?.base?.findings || []) {
        keys.add(findingSignature(finding));
    }
    for (const state of viewportReport?.statesWithNewIssues || []) {
        if (state.clickError) {
            keys.add(`click-error|${state.state || ""}|${state.clickError}`);
            continue;
        }
        for (const finding of state.findings || []) {
            keys.add(`state|${state.state || ""}|${findingSignature(finding)}`);
        }
    }
    return keys;
}

function collectViewportWarningKeys(viewportReport) {
    const keys = new Set();
    for (const warning of viewportReport?.base?.warnings || []) {
        keys.add(warningSignature(warning));
    }
    for (const deadLabel of viewportReport?.deadControls || []) {
        keys.add(`dead-control|${deadLabel}`);
    }
    return keys;
}

function computeMetricsDelta(beforeMetrics, afterMetrics) {
    if (!beforeMetrics || !afterMetrics) {
        return null;
    }
    const keys = ["interactiveCount", "buttonCount", "pillCount", "chromeHeightPx", "domElements"];
    const delta = {};
    for (const key of keys) {
        const beforeValue = typeof beforeMetrics[key] === "number" ? beforeMetrics[key] : 0;
        const afterValue = typeof afterMetrics[key] === "number" ? afterMetrics[key] : 0;
        delta[key] = {
            before: beforeValue,
            after: afterValue,
            delta: afterValue - beforeValue,
        };
    }
    return delta;
}

function detectViewportBloat(viewportName, beforeMetrics, afterMetrics) {
    if (!beforeMetrics || !afterMetrics) {
        return [];
    }
    const bloat = [];
    const chromeBefore = typeof beforeMetrics.chromeHeightPx === "number" ? beforeMetrics.chromeHeightPx : 0;
    const chromeAfter = typeof afterMetrics.chromeHeightPx === "number" ? afterMetrics.chromeHeightPx : 0;
    const chromeDelta = chromeAfter - chromeBefore;
    if (
        chromeDelta >= BASELINE_BLOAT_THRESHOLDS.chromeHeightDeltaPx &&
        (chromeBefore === 0 || chromeAfter / chromeBefore >= BASELINE_BLOAT_THRESHOLDS.chromeHeightRatio)
    ) {
        bloat.push({
            kind: "baseline-bloat",
            viewport: viewportName,
            metric: "chromeHeightPx",
            before: chromeBefore,
            after: chromeAfter,
            delta: chromeDelta,
            message: `Persistent chrome grew from ${chromeBefore}px to ${chromeAfter}px (+${chromeDelta}px)`,
        });
    }

    const buttonsBefore = typeof beforeMetrics.buttonCount === "number" ? beforeMetrics.buttonCount : 0;
    const buttonsAfter = typeof afterMetrics.buttonCount === "number" ? afterMetrics.buttonCount : 0;
    const buttonDelta = buttonsAfter - buttonsBefore;
    if (
        buttonDelta >= BASELINE_BLOAT_THRESHOLDS.buttonDelta &&
        (buttonsBefore === 0 || buttonsAfter / buttonsBefore >= BASELINE_BLOAT_THRESHOLDS.buttonRatio)
    ) {
        bloat.push({
            kind: "baseline-bloat",
            viewport: viewportName,
            metric: "buttonCount",
            before: buttonsBefore,
            after: buttonsAfter,
            delta: buttonDelta,
            message: `Button count grew from ${buttonsBefore} to ${buttonsAfter} (+${buttonDelta})`,
        });
    }

    const pillsBefore = typeof beforeMetrics.pillCount === "number" ? beforeMetrics.pillCount : 0;
    const pillsAfter = typeof afterMetrics.pillCount === "number" ? afterMetrics.pillCount : 0;
    const pillDelta = pillsAfter - pillsBefore;
    if (pillDelta >= BASELINE_BLOAT_THRESHOLDS.pillDelta && pillsAfter >= BASELINE_BLOAT_THRESHOLDS.minPillsAfter) {
        bloat.push({
            kind: "baseline-bloat",
            viewport: viewportName,
            metric: "pillCount",
            before: pillsBefore,
            after: pillsAfter,
            delta: pillDelta,
            message: `Badge pill count grew from ${pillsBefore} to ${pillsAfter} (+${pillDelta})`,
        });
    }

    return bloat;
}

export function loadBaselineFile(baselinePath) {
    const resolvedPath = path.resolve(baselinePath);
    if (!fs.existsSync(resolvedPath)) {
        throw new Error(`Baseline file not found: ${resolvedPath}`);
    }
    let parsed;
    try {
        parsed = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
    } catch (error) {
        throw new Error(`Invalid baseline JSON in ${resolvedPath}: ${error.message}`);
    }
    if (!parsed || typeof parsed !== "object" || (!Array.isArray(parsed.viewports) && !Array.isArray(parsed.targets))) {
        throw new Error(`Invalid baseline format in ${resolvedPath}: expected a loupe JSON result with "viewports" or "targets".`);
    }
    return parsed;
}

export function saveBaselineFile(outputPath, result) {
    const resolvedPath = path.resolve(outputPath);
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    fs.writeFileSync(resolvedPath, JSON.stringify(result, null, 2) + "\n", "utf8");
    return resolvedPath;
}

export function compareProbeWithBaseline(currentResult, baselineResult, options = {}) {
    const baselineByViewport = new Map();
    for (const viewportReport of baselineResult?.viewports || []) {
        baselineByViewport.set(viewportReport.viewport, viewportReport);
    }

    const viewportDiffs = [];
    let newFindingsCount = 0;
    let resolvedFindingsCount = 0;
    let unchangedFindingsCount = 0;
    let newWarningsCount = 0;
    let bloatCount = 0;

    for (const currentViewport of currentResult?.viewports || []) {
        const previousViewport = baselineByViewport.get(currentViewport.viewport) || null;
        const previousFindingKeys = previousViewport ? collectViewportFindingKeys(previousViewport) : new Set();
        const currentFindingKeys = collectViewportFindingKeys(currentViewport);
        const previousWarningKeys = previousViewport ? collectViewportWarningKeys(previousViewport) : new Set();

        const newFindings = [];
        for (const runtimeError of currentViewport.runtimeErrors || []) {
            const key = runtimeErrorSignature(runtimeError);
            if (!previousFindingKeys.has(key)) {
                newFindings.push({ ...runtimeError, source: "runtime" });
            }
        }
        for (const finding of currentViewport.base?.findings || []) {
            const key = findingSignature(finding);
            if (!previousFindingKeys.has(key)) {
                newFindings.push(finding);
            }
        }
        for (const state of currentViewport.statesWithNewIssues || []) {
            if (state.clickError) {
                const key = `click-error|${state.state || ""}|${state.clickError}`;
                if (!previousFindingKeys.has(key)) {
                    newFindings.push({
                        kind: "click-error",
                        state: state.state,
                        message: state.clickError,
                    });
                }
                continue;
            }
            for (const finding of state.findings || []) {
                const key = `state|${state.state || ""}|${findingSignature(finding)}`;
                if (!previousFindingKeys.has(key)) {
                    newFindings.push({ ...finding, state: state.state });
                }
            }
        }

        const newWarnings = [];
        for (const warning of currentViewport.base?.warnings || []) {
            const key = warningSignature(warning);
            if (!previousWarningKeys.has(key)) {
                newWarnings.push(warning);
            }
        }
        for (const deadLabel of currentViewport.deadControls || []) {
            const key = `dead-control|${deadLabel}`;
            if (!previousWarningKeys.has(key)) {
                newWarnings.push({
                    kind: "dead-control",
                    element: deadLabel,
                    message: `No DOM/state change after clicking "${deadLabel}"`,
                });
            }
        }

        let viewportUnchanged = 0;
        for (const key of currentFindingKeys) {
            if (previousFindingKeys.has(key)) {
                viewportUnchanged += 1;
            }
        }
        let viewportResolved = 0;
        for (const key of previousFindingKeys) {
            if (!currentFindingKeys.has(key)) {
                viewportResolved += 1;
            }
        }

        const beforeMetrics = previousViewport?.base?.metrics || null;
        const afterMetrics = currentViewport.base?.metrics || null;
        const metricsDelta = computeMetricsDelta(beforeMetrics, afterMetrics);
        const bloat = previousViewport
            ? detectViewportBloat(currentViewport.viewport, beforeMetrics, afterMetrics)
            : [];

        newFindingsCount += newFindings.length;
        resolvedFindingsCount += viewportResolved;
        unchangedFindingsCount += viewportUnchanged;
        newWarningsCount += newWarnings.length;
        bloatCount += bloat.length;

        viewportDiffs.push({
            viewport: currentViewport.viewport,
            matched: Boolean(previousViewport),
            newFindings,
            resolvedFindingsCount: viewportResolved,
            unchangedFindingsCount: viewportUnchanged,
            newWarnings,
            bloat,
            metricsDelta,
        });
    }

    const regressed =
        newFindingsCount > 0 ||
        bloatCount > 0 ||
        (Boolean(options.strictWarnings) && newWarningsCount > 0);

    return {
        baselinePath: options.baselinePath || "",
        regressed,
        newFindingsCount,
        resolvedFindingsCount,
        unchangedFindingsCount,
        newWarningsCount,
        bloatCount,
        viewports: viewportDiffs,
    };
}

export function compareBatchWithBaseline(currentBatch, baselineBatch, options = {}) {
    const baselineTargets = Array.isArray(baselineBatch?.targets) ? baselineBatch.targets : [];
    const byUrl = new Map();
    for (const target of baselineTargets) {
        if (target?.url) {
            byUrl.set(target.url, target);
        }
    }

    let newFindingsCount = 0;
    let resolvedFindingsCount = 0;
    let unchangedFindingsCount = 0;
    let newWarningsCount = 0;
    let bloatCount = 0;
    let regressed = false;

    const currentTargets = currentBatch?.targets || [];
    for (let index = 0; index < currentTargets.length; index += 1) {
        const currentTarget = currentTargets[index];
        const baselineTarget = byUrl.get(currentTarget.url) || baselineTargets[index] || { viewports: [] };
        const diff = compareProbeWithBaseline(currentTarget, baselineTarget, options);
        currentTarget.baseline = diff;
        newFindingsCount += diff.newFindingsCount;
        resolvedFindingsCount += diff.resolvedFindingsCount;
        unchangedFindingsCount += diff.unchangedFindingsCount;
        newWarningsCount += diff.newWarningsCount;
        bloatCount += diff.bloatCount;
        if (diff.regressed) {
            regressed = true;
        }
    }

    return {
        baselinePath: options.baselinePath || "",
        regressed,
        newFindingsCount,
        resolvedFindingsCount,
        unchangedFindingsCount,
        newWarningsCount,
        bloatCount,
    };
}
