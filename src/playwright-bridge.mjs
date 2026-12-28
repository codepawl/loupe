import { setupRules, inspectRules, finalizeRules } from "./rules/runtime.mjs";
import { trackEditor } from "./editor.mjs";
import { inferDesign } from "./design.mjs";
import { tryRepairs } from "./repairs.mjs";
import { trackRows } from "./incremental.mjs";
import { runAxeAudit } from "./a11y.mjs";
import { collectSearchRoots } from "./browser.mjs";
import { cssBlameTargets, enrichFindingsWithCssBlame, prepareCssBlame } from "./css-blame.mjs";
import { checkFocusVisibility } from "./focus.mjs";
import { inspectPageState } from "./inspect.mjs";
import { runDualCapturePixelContrast, scorePixelTargets, reusePixelContrast, sampleExposedEdge } from "./pixel-contrast.mjs";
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

// Explicitly opt in to a reversible live preview. Ordinary audits never
// enter this path. Reject new issues even if the overall count decreases.
export async function previewRepairs(page, options = {}) {
    const settings = {inferDesign:true,...options,noReceipt:true};
    const before = await auditPage(page,settings);
    const issues = report=>[...report.findings,...report.warnings];
    const handle = await page.evaluateHandle(tryRepairs,issues(before));
    let disposed = false;
    const undo = async ()=>{
        if (disposed) return;
        disposed = true;
        try {
            await handle.evaluate(preview=>preview.undo());
        } finally {
            await handle.dispose();
        }
    };
    try {
        const edits = await handle.evaluate(preview=>preview.edits);
        const after = await auditPage(page,settings);
        const remaining = issues(after);
        const key = item=>JSON.stringify([item.kind,item.selector,item.element,item.message]);
        const original = new Map();
        for (const item of issues(before)) original.set(key(item),(original.get(key(item)) ?? 0)+1);
        const verified = edits.length>0 && remaining.length<issues(before).length &&
            remaining.every(item=>{
                const count = original.get(key(item));
                if (!count) return false;
                original.set(key(item),count-1);
                return true;
            }) &&
            !edits.some(edit=>remaining.some(item=>item.kind===edit.kind &&
                (item.connector || item.selector)===edit.selector));
        if (!verified) await undo();
        return {before,after,edits,verified,undo};
    } catch (error) {
        await undo();
        throw error;
    }
}

// Project choices, never inferred from arbitrary pages. Re-read every
// selector even on a cached editor scan so CSS-only changes are visible.
function checkDesignValues(checks) {
    const warnings = [];
    for (const {selector,property,px} of checks) {
        if (typeof selector !== "string" || !Number.isFinite(px) || px < 0 ||
            !/^(padding-(left|right|top|bottom)|row-gap|column-gap|border-top-left-radius|font-size)$/.test(property)) {
            throw new TypeError("Invalid design check");
        }
        const nodes = document.querySelectorAll(selector);
        if (!nodes.length) throw new Error("No match for design check "+selector);
        for (const node of nodes) {
            const {left,top,width,height} = node.getBoundingClientRect();
            if (!width || !height || getComputedStyle(node).visibility !== "visible") continue;
            const value = getComputedStyle(node).getPropertyValue(property);
            if (value.endsWith("px") && Math.abs(Number(value.slice(0,-2))-px)<0.01) continue;
            warnings.push({kind:"design-value",element:node.localName,selector,box:{left,top,width,height},
                message:property+" is "+value+", expected "+px+"px"});
        }
    }
    return warnings;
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
        protectEditing: session?.protectEditing ?? (focus && options.checkFocus === undefined),
        editor: session?.editor,
        prepareOnIdle: options.prepareOnIdle !== false,
        surfaces: session?.capture?.surfaces,
        tracker: session?.tracker,
        readLocal: Boolean(overlap || runtime),
        textWords: session?.metrics?.textWords,
    });
    const [inspection,local] = overlap
        ? await Promise.all([pending, new Promise(resolve => setImmediate(resolve)).then(() => setupRules(options))])
        : [await pending,runtime];
    if (inspection.fallback) return inspection;
    if (session?.deferred && !inspection.focusDeferred) return {fallback:"editor closed"};
    if (session) {
        session.scanned = inspection.scanned;
        session.changed = inspection.changed;
        // An active portal already contains the complete modal scope.
        if (session.editor) {
            session.layout = inspection.reusedLayout;
            session.prepared = inspection.prepared;
            session.preparationMs = inspection.preparationMs;
            // The editor guard rejects stylesheet, layout and selector state changes.
            // Never carry source attribution across a rejected layout.
            if (!session.layout || session.prepared) session.rules.clear();
            session.paint = false;
        } else if (!inspection.modal) {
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
    const design = options.inferDesign ? await page.evaluate(inferDesign) : null;
    if (design && !ignoreRuleSet.has("design-outlier")) warnings.push(...design.warnings);
    if (options.designChecks?.length && !ignoreRuleSet.has("design-value")) {
        warnings.push(...await page.evaluate(checkDesignValues,options.designChecks));
    }

    if (pixels) {
        const reuse = inspection.reuseSurface
            ? scorePixelTargets(inspection.pixelTargets.targets.map(target=>[target,session.capture.surfaces[target.surface]]),session.capture.surfaces)
            : inspection.samePaint && reusePixelContrast(session?.capture,inspection.pixelTargets);
        const edge = !reuse && inspection.samePaint && await sampleExposedEdge(page,session.capture,inspection.pixelTargets);
        const pixelResult = reuse || edge || await runDualCapturePixelContrast(page, ignoreRuleSet, inspection.samePaint ? undefined : inspection.pixelTargets);
        if (session?.editor) {
            session.edge = Boolean(edge);
            session.recapture = Boolean(inspection.pixelTargets?.targets.length && !reuse && !edge);
            if (session.recapture) session.layout = false;
            session.paint = Boolean(reuse);
            session.capture = pixelResult.checked ? pixelResult : null;
            if (session.capture) session.capture.offsetY = inspection.pixelTargets?.offsetY;
        }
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

    if ((focus || session?.rowFocus && (inspection.refreshFocus || session.forceFocus)) && !inspection.focusDeferred) {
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
            const attributionKey = finding => session.editor
                ? JSON.stringify([finding.kind,finding.hitTest?.selector,finding.selector])
                : inspection.styleKeys[inspection.findings.indexOf(finding)];
            const missing = [];
            for (const finding of targets) {
                const key = attributionKey(finding);
                if (finding.kind === "contrast-check" && inspection.inheritedContrast?.includes(finding.selector)) {
                    session.rules.set(key,undefined);
                    continue;
                }
                if (!key || !session.rules.has(key)) missing.push(finding);
                else if (session.rules.get(key)) finding.cssRule = session.rules.get(key);
            }
            await enrichFindingsWithCssBlame(page.context(), page, missing);
            if (session.rules.size > 256) session.rules.clear();
            for (const finding of missing) {
                const key = attributionKey(finding);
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
        ...(design ? {designProfiles:design.profiles} : {}),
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
        const tracker = state.tracker ?? state.editor;
        state = undefined;
        await tracker.evaluate(handle => handle.dispose()).catch(() => {});
        await tracker.dispose().catch(() => {});
    };
    const scan = async () => {
        let reason = "initial";
        if (state) {
            const delta = await runAudit(page, state.editor ? options : partial, state);
            if (state.editor && !delta.fallback) {
                const path = state.edge ? "edge" : state.layout ? (state.prepared ? "prepared" : "fields") : state.paint ? "pixels" : "refresh";
                return { ...delta, mode:path === "refresh" ? "full" : "incremental", path,
                    preparationMs:state.preparationMs,
                    ...(path === "refresh" ? {reason:state.recapture ? "fresh contrast capture" : "layout changed"} : {}),
                    scanned:state.scanned, changed:state.changed };
            }
            if (!delta.fallback) {
                return { ...delta, mode: "incremental", scanned: state.scanned, changed: state.changed };
            }
            reason = delta.fallback;
            await clear();
        }
        if (options.checkFocus !== true) {
            const editor = await page.evaluateHandle(trackEditor,rowSelector);
            if (await editor.evaluate(value=>Boolean(value))) {
                state = {editor,rules:new Map()};
                const seed = await runAudit(page,options,state);
                if (!seed.fallback) return {...seed,mode:"full",reason,scanned:state.scanned,changed:0};
                await clear();
            } else await editor.dispose();
        }
        const full = await auditPage(page, options);
        const metrics = full.result.viewports[0].base.metrics;
        const [tracker] = await Promise.all([page.evaluateHandle(trackRows, rowSelector), prepareCssBlame(page)]);
        const rowFocus = options.checkFocus !== false &&
            !(options.ignoreRules?.includes("focus-visible") && options.ignoreRules?.includes("focus-obscured"));
        state = { tracker, metrics, rules: new Map(), rowFocus,
            forceFocus: options.checkFocus === true, protectEditing: rowFocus && options.checkFocus === undefined,
            deferred:full.focusDeferred };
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
