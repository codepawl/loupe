import { runAxeAudit } from "./a11y.mjs";
import { collectSearchRoots } from "./browser.mjs";
import { enrichFindingsWithCssBlame } from "./css-blame.mjs";
import { checkFocusVisibility } from "./focus.mjs";
import { inspectPageState } from "./inspect.mjs";
import { runDualCapturePixelContrast } from "./pixel-contrast.mjs";
import { formatAgentSummary, formatSummary } from "./report.mjs";

function filterByIgnoreRules(items, ignoreRuleSet) {
    if (!ignoreRuleSet || ignoreRuleSet.size === 0) {
        return items;
    }
    return items.filter((item) => !ignoreRuleSet.has(item.kind));
}

export async function auditPage(page, options = {}) {
    const startedAt = Date.now();
    const ignoreRuleSet = new Set(Array.isArray(options.ignoreRules) ? options.ignoreRules : []);
    const strictWarnings = Boolean(options.strictWarnings);
    const inspection = await inspectPageState(page, { slopCopy: Boolean(options.slopCopy) });
    const findings = filterByIgnoreRules([...inspection.findings], ignoreRuleSet);
    const warnings = filterByIgnoreRules([...inspection.warnings], ignoreRuleSet);

    if (options.pixelContrast !== false && !ignoreRuleSet.has("pixel-contrast")) {
        const pixelResult = await runDualCapturePixelContrast(page, ignoreRuleSet);
        findings.push(...pixelResult.findings);
        warnings.push(...pixelResult.warnings);
    }

    if (options.a11y) {
        const axeResult = await runAxeAudit(page, {
            ignoreRuleSet,
            searchRoots: collectSearchRoots(process.cwd()),
        });
        findings.push(...axeResult.findings);
        warnings.push(...axeResult.warnings);
    }

    if (options.checkFocus !== false && (!ignoreRuleSet.has("focus-visible") || !ignoreRuleSet.has("focus-obscured"))) {
        const focusWarnings = await checkFocusVisibility(page);
        if (!ignoreRuleSet.has("focus-visible")) {
            warnings.push(...focusWarnings);
        }
        if (!ignoreRuleSet.has("focus-obscured") && Array.isArray(focusWarnings.obscuredFindings)) {
            findings.push(...focusWarnings.obscuredFindings);
        }
    }

    if (findings.length > 0 && typeof page.context === "function") {
        await enrichFindingsWithCssBlame(page.context(), page, findings);
    }

    const viewport = typeof page.viewportSize === "function" ? page.viewportSize() : null;
    const viewportLabel = viewport ? `${viewport.width}x${viewport.height}` : "active";
    const passed = findings.length === 0 && (!strictWarnings || warnings.length === 0);

    const probeShape = {
        url: typeof page.url === "function" ? page.url() : "",
        durationMs: Date.now() - startedAt,
        stress: false,
        totalFindings: findings.length,
        totalWarnings: warnings.length,
        passed,
        viewports: [
            {
                viewport: viewportLabel,
                runtimeErrors: [],
                base: {
                    interactiveCount: inspection.interactiveCount,
                    metrics: inspection.metrics,
                    findingsTotal: findings.length,
                    warningsTotal: warnings.length,
                    findings,
                    warnings,
                    screenshot: null,
                    screenshotCrop: null,
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
        ],
    };

    const summary = formatSummary(probeShape);
    const agentSummary = formatAgentSummary(probeShape);

    return {
        url: probeShape.url,
        passed,
        findings,
        warnings,
        summary,
        agentSummary,
        result: probeShape,
        assertClean() {
            if (!passed) {
                throw new Error(`loupe audit failed:\n${agentSummary}`);
            }
        },
    };
}

export function withLoupe(baseTest, defaultOptions = {}) {
    if (!baseTest || typeof baseTest.extend !== "function") {
        throw new Error("withLoupe(test) requires a Playwright test object with an .extend() method.");
    }
    return baseTest.extend({
        loupe: async ({ page }, use) => {
            const fixture = {
                audit(overrides = {}) {
                    return auditPage(page, { ...defaultOptions, ...overrides });
                },
                async assertClean(overrides = {}) {
                    const report = await auditPage(page, { ...defaultOptions, ...overrides });
                    report.assertClean();
                    return report;
                },
            };
            await use(fixture);
        },
    });
}
