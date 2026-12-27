import { setupRules, inspectRules, finalizeRules } from "./rules/runtime.mjs";
import { trackRows } from "./incremental.mjs";
import { runAxeAudit } from "./a11y.mjs";
import { collectSearchRoots } from "./browser.mjs";
import { cssBlameTargets, enrichFindingsWithCssBlame, prepareCssBlame } from "./css-blame.mjs";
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
    return runAudit(page, options);
}

async function runAudit(page, options, session) {
    const startedAt = Date.now();
    const ignoreRuleSet = new Set(Array.isArray(options.ignoreRules) ? options.ignoreRules : []);
    const strictWarnings = Boolean(options.strictWarnings);
    const pixels = options.pixelContrast !== false && !ignoreRuleSet.has("pixel-contrast");
    const focus = options.checkFocus !== false && (!ignoreRuleSet.has("focus-visible") || !ignoreRuleSet.has("focus-obscured"));
    // Once tracking is active the browser can inspect while Node re-reads
    // the project. A changed or disabled rule takes effect on the next scan.
    const overlap = session && options.projectDir;
    const runtime = !overlap && options.projectDir ? setupRules(options) : null;
    const pending = inspectPageState(page, {
        slopCopy: Boolean(options.slopCopy),
        pixels,
        focus: focus && !options.a11y,
        protectEditing: focus && options.checkFocus === undefined,
        tracker: session?.tracker,
        readLocal: Boolean(overlap || runtime),
        textWords: session?.metrics.textWords,
    });
    const [inspection,local] = overlap
        ? await Promise.all([pending, new Promise(resolve => setImmediate(resolve)).then(() => setupRules(options))])
        : [await pending,runtime];
    if (inspection.fallback) return inspection;
    if (session) {
        session.scanned = inspection.scanned;
        session.changed = inspection.changed;
        // An active portal already contains the complete modal scope.
        if (!inspection.modal) {
            session.initialPills ??= inspection.metrics.pillCount;
            const baseline = session.metrics;
            const [interactive,buttons,links] = inspection.controlDelta;
            inspection.metrics = {
                ...baseline,
                textWords: inspection.metrics.textWords,
                domElements: baseline.domElements + inspection.elementDelta,
                interactiveCount: baseline.interactiveCount + interactive,
                buttonCount: baseline.buttonCount + buttons,
                linkCount: baseline.linkCount + links,
                pillCount: baseline.pillCount + inspection.metrics.pillCount - session.initialPills,
            };
            inspection.interactiveCount = inspection.metrics.interactiveCount;
        }
    }
    if (local) await inspectRules(page,local,inspection,ignoreRuleSet);
    const findings = filterByIgnoreRules([...inspection.findings], ignoreRuleSet);
    const warnings = filterByIgnoreRules([...inspection.warnings], ignoreRuleSet);

    if (pixels) {
        const pixelResult = await runDualCapturePixelContrast(page, ignoreRuleSet, inspection.pixelTargets);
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

    if (focus && !inspection.focusDeferred) {
        const focusWarnings = await checkFocusVisibility(page, undefined, inspection.focusProbe);
        if (!ignoreRuleSet.has("focus-visible")) {
            warnings.push(...focusWarnings);
        }
        if (!ignoreRuleSet.has("focus-obscured") && Array.isArray(focusWarnings.obscuredFindings)) {
            findings.push(...focusWarnings.obscuredFindings);
        }
    }

    if (findings.length > 0 && typeof page.context === "function") {
        if (session) {
            const targets = cssBlameTargets(findings);
            const missing = [];
            for (const finding of targets) {
                const key = inspection.styleKeys[inspection.findings.indexOf(finding)];
                if (!key || !session.rules.has(key)) missing.push(finding);
                else if (session.rules.get(key)) finding.cssRule = session.rules.get(key);
            }
            await enrichFindingsWithCssBlame(page.context(), page, missing);
            if (session.rules.size > 256) session.rules.clear();
            for (const finding of missing) {
                const key = inspection.styleKeys[inspection.findings.indexOf(finding)];
                if (key) session.rules.set(key, finding.cssRule);
            }
        } else {
            await enrichFindingsWithCssBlame(page.context(), page, findings);
        }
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

    finalizeRules(local, probeShape.url, passed, options.ignoreRules);
    const summary = formatSummary(probeShape);
    const agentSummary = formatAgentSummary(probeShape);

    return {
        url: probeShape.url,
        ...(inspection.focusDeferred ? { focusDeferred:true } : {}),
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

// Experimental for independent lists. A new session always starts with a full audit.
export function createIncrementalAudit(page, rowSelector, options = {}) {
    if (!rowSelector?.trim()) throw new TypeError("Expected a nonempty CSS row selector");
    let state;
    let closed = false;
    let queue = Promise.resolve();
    const partial = { ...options, checkFocus: false, pixelContrast: false };
    const clear = async () => {
        if (!state) return;
        const { tracker } = state;
        state = undefined;
        await tracker.evaluate(handle => handle.dispose()).catch(() => {});
        await tracker.dispose().catch(() => {});
    };
    const scan = async () => {
        let reason = "initial";
        if (state) {
            const delta = await runAudit(page, partial, state);
            if (!delta.fallback) {
                return { ...delta, mode: "incremental", scanned: state.scanned, changed: state.changed };
            }
            reason = delta.fallback;
            await clear();
        }
        const full = await auditPage(page, options);
        const metrics = full.result.viewports[0].base.metrics;
        if (full.focusDeferred) {
            return { ...full, mode:"full", reason:"active text editor", scanned:metrics.domElements, changed:0 };
        }
        const [tracker] = await Promise.all([page.evaluateHandle(trackRows, rowSelector), prepareCssBlame(page)]);
        state = { tracker, metrics, rules: new Map() };
        const preview = await runAudit(page, { ...partial, noReceipt: true }, state);
        const sameIssues = !preview.fallback &&
            JSON.stringify([full.findings, full.warnings]) === JSON.stringify([preview.findings, preview.warnings]);
        if (!sameIssues) {
            reason = preview.fallback || "baseline has nonlocal issues";
            await clear();
        }
        return { ...full, mode: "full", reason, scanned: metrics.domElements, changed: 0 };
    };
    return {
        scan() {
            if (closed) return Promise.reject(new Error("Incremental audit disposed"));
            const next = queue.then(scan);
            queue = next.then(() => {}, clear);
            return next;
        },
        dispose() {
            closed = true;
            return queue.then(clear);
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
