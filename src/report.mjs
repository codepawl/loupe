export function formatFindingDetail(finding) {
    if (finding.kind === "overlap" || finding.kind === "surface-overlap" || finding.kind === "text-occluded") {
        const pointText = Array.isArray(finding.point) ? ` at ${finding.point.join(",")}` : "";
        return `${finding.first} overlaps ${finding.second} (${finding.overlap}${pointText})`;
    }
    return finding.message || `${finding.element || ""} ${finding.sides ? finding.sides.join(",") : finding.src || ""}`.trim();
}

export function formatSummary(result) {
    const lines = [
        `loupe ${result.passed ? "PASS" : "FAIL"} (${result.totalFindings} findings, ${result.totalWarnings} warnings) -> ${result.url}`,
    ];
    for (const report of result.viewports) {
        lines.push(
            `  [${report.viewport}] interactive=${report.base.interactiveCount} findings=${report.base.findingsTotal} runtimeErrors=${report.runtimeErrors.length} warnings=${report.base.warningsTotal} deadControls=${report.deadControls.length}`
        );
        for (const runtimeError of report.runtimeErrors.slice(0, 5)) {
            lines.push(`    - [${runtimeError.kind}] ${runtimeError.message || `${runtimeError.status} ${runtimeError.url}`}`);
        }
        for (const finding of report.base.findings.slice(0, 8)) {
            lines.push(`    - [${finding.kind}] ${formatFindingDetail(finding)}`);
        }
        if (report.base.screenshot) {
            lines.push(`    screenshot: ${report.base.screenshot}`);
        }
        for (const state of report.statesWithNewIssues.slice(0, 6)) {
            lines.push(`    state "${state.state}": ${state.clickError || `${state.findingsTotal} findings`}`);
            for (const finding of (state.findings || []).slice(0, 5)) {
                lines.push(`      - [${finding.kind}] ${formatFindingDetail(finding)}`);
            }
            if (state.screenshot) {
                lines.push(`      screenshot: ${state.screenshot}`);
            }
        }
        if (report.deadControls.length > 0) {
            lines.push(`    warnings (no-op clicks): ${report.deadControls.join(", ")}`);
        }
        for (const warning of report.base.warnings.slice(0, 5)) {
            const detail =
                warning.message ||
                warning.size ||
                (warning.scrollWidth != null ? `${warning.scrollWidth}px > ${warning.clientWidth}px` : "");
            lines.push(`    warning [${warning.kind}]: ${warning.element}${detail ? ` (${detail})` : ""}`);
        }
    }
    return lines.join("\n") + "\n";
}
