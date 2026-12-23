export function formatFindingDetail(finding) {
    if (
        finding.kind === "overlap" ||
        finding.kind === "surface-overlap" ||
        finding.kind === "text-occluded" ||
        finding.kind === "text-collision"
    ) {
        const pointText = Array.isArray(finding.point) ? ` at ${finding.point.join(",")}` : "";
        return `${finding.first} overlaps ${finding.second} (${finding.overlap}${pointText})`;
    }
    return finding.message || `${finding.element || ""} ${finding.sides ? finding.sides.join(",") : finding.src || ""}`.trim();
}

function formatTruncationLine(totalCount, shownCount, label, indent) {
    const remaining = totalCount - shownCount;
    if (remaining <= 0) {
        return null;
    }
    return `${indent}... and ${remaining} more ${label}`;
}

export function formatSummary(result) {
    const durationText = typeof result.durationMs === "number" ? ` in ${(result.durationMs / 1000).toFixed(1)}s` : "";
    const lines = [
        `loupe ${result.passed ? "PASS" : "FAIL"} (${result.totalFindings} findings, ${result.totalWarnings} warnings)${durationText} -> ${result.url}`,
    ];
    for (const report of result.viewports) {
        lines.push(
            `  [${report.viewport}] interactive=${report.base.interactiveCount} findings=${report.base.findingsTotal} runtimeErrors=${report.runtimeErrors.length} warnings=${report.base.warningsTotal} deadControls=${report.deadControls.length}`
        );
        const shownRuntimeErrors = report.runtimeErrors.slice(0, 5);
        for (const runtimeError of shownRuntimeErrors) {
            lines.push(`    - [${runtimeError.kind}] ${runtimeError.message || `${runtimeError.status} ${runtimeError.url}`}`);
        }
        const runtimeOverflow = formatTruncationLine(report.runtimeErrors.length, shownRuntimeErrors.length, "runtime errors", "    ");
        if (runtimeOverflow) {
            lines.push(runtimeOverflow);
        }

        const shownFindings = report.base.findings.slice(0, 8);
        for (const finding of shownFindings) {
            lines.push(`    - [${finding.kind}] ${formatFindingDetail(finding)}`);
        }
        const baseFindingsTotal = Math.max(report.base.findingsTotal, report.base.findings.length);
        const findingsOverflow = formatTruncationLine(baseFindingsTotal, shownFindings.length, "findings", "    ");
        if (findingsOverflow) {
            lines.push(findingsOverflow);
        }
        if (report.base.screenshot) {
            lines.push(`    screenshot: ${report.base.screenshot}`);
        }

        const shownStates = report.statesWithNewIssues.slice(0, 6);
        for (const state of shownStates) {
            const countLabel = state.findingsTotal === 1 ? "1 finding" : `${state.findingsTotal} findings`;
            lines.push(`    state "${state.state}": ${state.clickError || countLabel}`);
            const stateFindings = state.findings || [];
            const shownStateFindings = stateFindings.slice(0, 5);
            for (const finding of shownStateFindings) {
                lines.push(`      - [${finding.kind}] ${formatFindingDetail(finding)}`);
            }
            const stateOverflow = formatTruncationLine(stateFindings.length, shownStateFindings.length, "state findings", "      ");
            if (stateOverflow) {
                lines.push(stateOverflow);
            }
            if (state.screenshot) {
                lines.push(`      screenshot: ${state.screenshot}`);
            }
        }
        const statesOverflow = formatTruncationLine(report.statesWithNewIssues.length, shownStates.length, "states", "    ");
        if (statesOverflow) {
            lines.push(statesOverflow);
        }

        if (report.deadControls.length > 0) {
            lines.push(`    warnings (no-op clicks): ${report.deadControls.join(", ")}`);
        }

        const shownWarnings = report.base.warnings.slice(0, 5);
        for (const warning of shownWarnings) {
            const detail =
                warning.message ||
                warning.size ||
                (warning.scrollWidth != null ? `${warning.scrollWidth}px > ${warning.clientWidth}px` : "");
            lines.push(`    warning [${warning.kind}]: ${warning.element}${detail ? ` (${detail})` : ""}`);
        }
        const baseWarningsTotal = Math.max(report.base.warningsTotal, report.base.warnings.length);
        const warningsOverflow = formatTruncationLine(baseWarningsTotal, shownWarnings.length, "warnings", "    ");
        if (warningsOverflow) {
            lines.push(warningsOverflow);
        }
    }
    return lines.join("\n") + "\n";
}

export function formatBatchSummary(batchResult) {
    const durationText =
        typeof batchResult.durationMs === "number" ? ` in ${(batchResult.durationMs / 1000).toFixed(1)}s` : "";
    const header = `loupe ${batchResult.passed ? "PASS" : "FAIL"} (${batchResult.targets.length} targets, ${batchResult.totalFindings} findings, ${batchResult.totalWarnings} warnings)${durationText}`;
    const body = batchResult.targets.map((targetResult) => formatSummary(targetResult).trimEnd());
    return [header, ...body].join("\n") + "\n";
}
