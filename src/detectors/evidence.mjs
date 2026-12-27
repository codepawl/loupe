// Only numeric observations and fixed vocabulary belong in portable evidence.
// The live report keeps selectors, source paths and labels outside this payload.
export function createReporter(ctx) {
    return (node, kind, message, metric, value, threshold, severity = "warning", state = "base") => {
        if (ctx.isRuleIgnoredOnElement(node, kind) || !Number.isFinite(value)) return;
        const box = ctx.boxOf(node.getBoundingClientRect());
        const item = {
            kind, message, box,
            element: ctx.describeElement(node),
            selector: ctx.buildCssSelector(node),
            evidence: {
                schemaVersion: 1, state: ctx.evalOptions.state || state,
                metric, value: Number(value.toFixed(3)), threshold,
                viewport: [ctx.viewportWidth, ctx.viewportHeight],
            },
        };
        if (severity === "finding") {
            ctx.findings.push(item);
            // A scrolled target no longer matches the restored screenshot.
            if (state === "base") ctx.highlightBoxes.push({ ...box, label: kind.toUpperCase() });
        } else {
            ctx.warnings.push(item);
        }
    };
}
