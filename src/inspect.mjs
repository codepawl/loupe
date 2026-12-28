import { readScene } from "./rules/scene.mjs";
import { createFocusProbe } from "./focus.mjs";
import { collectPixelTargets, MAX_PIXEL_TARGETS } from "./pixel-contrast.mjs";
import { readFileSync } from "node:fs";
import { createInspectContext } from "./detectors/context.mjs";
import { createHitTestProbe } from "./detectors/hit-test.mjs";
import { candidates, createPairSearch } from "./detectors/pairs.mjs";
import { runLayoutDetectors } from "./detectors/layout.mjs";
import { runSpacingDetectors } from "./detectors/spacing.mjs";
import { runVisualDetectors } from "./detectors/visual.mjs";

import { createReporter } from "./detectors/evidence.mjs";
import { inspectIcons } from "./detectors/svg.mjs";
import { inspectConnectors } from "./detectors/connectors.mjs";
import { inspectCardsAndForms } from "./detectors/cards-and-forms.mjs";
import { inspectTheme } from "./detectors/theme.mjs";
import { inspectScroll } from "./detectors/scroll.mjs";

const INSPECT_PAGE_FN = new Function(
    "evalOptions",
    "pairSearch",
    "collectPixels",
    `
const createInspectContext = ${createInspectContext.toString()};
const createHitTestProbe = ${createHitTestProbe.toString()};
const runLayoutDetectors = ${runLayoutDetectors.toString()};
const runVisualDetectors = ${runVisualDetectors.toString()};
const runSpacingDetectors = ${runSpacingDetectors.toString()};
function* stages() {
const memo = evalOptions.editorState?.memo;
const saved = memo?.core;
const ctx = saved?.ctx ?? createInspectContext(evalOptions);
const report = (${createReporter.toString()})(ctx);
if (saved) {
    ctx.findings.length = saved.findings;
    ctx.warnings.length = saved.warnings;
    ctx.highlightBoxes.length = saved.boxes;
} else {
    ctx.pairs = pairSearch ?? (() => null);
    if (evalOptions.prepare) yield;
    runLayoutDetectors(ctx, createHitTestProbe(ctx));
    if (evalOptions.prepare) yield;
    runVisualDetectors(ctx);
    if (evalOptions.prepare) yield;
    runSpacingDetectors(ctx);
    if (evalOptions.prepare) yield;
    (${inspectIcons.toString()})(ctx, report);
    (${inspectConnectors.toString()})(ctx, report);
    if (memo) memo.core = {ctx, findings:ctx.findings.length, warnings:ctx.warnings.length, boxes:ctx.highlightBoxes.length};
}
let result = saved?.report;
if (!result) {
    (${inspectCardsAndForms.toString()})(ctx, report);
    (${inspectTheme.toString()})(ctx, report);
    if (evalOptions.scroll) (${inspectScroll.toString()})(ctx, report);
    result = ctx.finalize();
}
if (evalOptions.prepare) {
    if (evalOptions.pixels) memo.core.targets = collectPixels(${MAX_PIXEL_TARGETS}, ctx.getStyle, ctx.getRect, ctx.textRects, ctx.directText, evalOptions.editor.surface, true);
    memo.core.prepared = true;
    memo.core.report = result;
    return;
}
if (memo) {
    result.reusedLayout = Boolean(saved);
    result.prepared = Boolean(saved?.prepared);
    result.preparationMs = evalOptions.editorState.preparationMs;
    if (saved) {
        saved.prepared = false;
        saved.report = null;
    }
    result.changed = evalOptions.editorState.changed;
    result.scanned = saved && !result.prepared ? ctx.select("input,textarea,select").length : ctx.allElements.length;
}
if (saved?.targets?.targets.length === 0 && evalOptions.pixels) {
    result.pixelTargets = saved.targets;
} else if (saved?.targets && evalOptions.pixels && evalOptions.editor.samePaint(saved.targets)) {
    result.samePaint = true;
    result.pixelTargets = saved.targets;
} else if (collectPixels && evalOptions.pixels) {
    try {
        result.pixelTargets = collectPixels(${MAX_PIXEL_TARGETS}, ctx.getStyle, ctx.getRect, ctx.textRects, ctx.directText, evalOptions.editor?.surface);
        if (memo && !saved?.targets && evalOptions.editor.samePaint(result.pixelTargets)) {
            result.samePaint = true;
            document.querySelectorAll("[data-loupe-pixel-id]").forEach(node=>node.removeAttribute("data-loupe-pixel-id"));
        }
        if (memo) memo.core.targets = result.pixelTargets;
    } catch {
        // The standalone pixel pass can retry with fresh geometry.
    }
}
if (memo && !result.samePaint && result.pixelTargets?.targets.length &&
    result.pixelTargets.targets.every(target=>target.surface && evalOptions.surfaces?.[target.surface])) {
    result.reuseSurface = true;
    document.querySelectorAll("[data-loupe-pixel-id]").forEach(node=>node.removeAttribute("data-loupe-pixel-id"));
}
return result;
}
const task = stages();
return evalOptions.prepare ? task : task.next().value;
`
);

// Only a guarded editor session can keep a detector context. Navigation
// destroys its execution context, even when the next URL is identical.
const inspectors = new WeakMap();
const pairModule = readFileSync(new URL("./detectors/pairs.wasm", import.meta.url), "base64");
const installInspector = new Function(`
    const pairSearch = (${createPairSearch.toString()})(${candidates.toString()}, "${pairModule}", "auto");
    const collectPixels = ${collectPixelTargets.toString()};
    const prepare = ${createFocusProbe.toString()};
    const inspect = ${INSPECT_PAGE_FN.toString()};
    const scene = ${readScene.toString()};
    const probes = new Map();
    let next = 0;
    const scan = options => {
        if (options.editor) {
            options.editorState = options.editor.read();
            if (options.editorState.reason) return {fallback:options.editorState.reason};
            if (options.prepareOnIdle) {
                const {pixels,slopCopy,editor} = options;
                editor.arm(editorState=>inspect({editorState,editor,prepare:true,pixels,slopCopy},pairSearch,collectPixels));
            }
        }
        if (options.tracker) {
            options.scope = options.tracker.read(options.textWords);
            if (options.scope.reason) return { fallback: options.scope.reason };
        }
        const result = inspect(options, pairSearch, collectPixels);
        if (result.prepared) {
            result.inheritedContrast = result.findings.filter(item=>item.kind==="contrast-check" &&
                options.editor.inheritedContrast(item.selector)).map(item=>item.selector);
        }
        if (options.readLocal) result.localScene = scene(options.scope?.visibleRoots);
        if (options.scope) {
            result.scanned = options.scope.bodyNodes.length;
            result.changed = options.scope.changed;
            result.modal = options.scope.modal;
            result.refreshFocus = options.scope.refreshFocus;
            result.elementDelta = options.scope.elementDelta;
            result.controlDelta = options.scope.controlDelta;
            // A DOM selector alone cannot identify a CSS rule after an edit.
            result.styleKeys = result.findings.map(item => {
                const selector = item.hitTest?.selector ?? item.selector;
                if (!selector) return null;
                try {
                    const target = document.querySelector(selector);
                    if (target) return JSON.stringify([options.scope.revision, options.scope.styleKey(target), item.kind, selector, target.style.cssText]);
                } catch {
                    // Invalid selectors fall through to the normal source lookup.
                }
                return null;
            });
        }
        // Preserve the screenshot and axe ordering when either still needs the page.
        const active = document.activeElement;
        if (options.protectEditing && active && (active.isContentEditable ||
            active.matches("textarea,input") && (active.selectionStart != null || active.matches("input[type=email],input[type=number]")))) {
            // A native Tab can commit a React editor through its blur handler.
            result.focusDeferred = true;
        }
        if (options.focus && !result.focusDeferred && (!options.pixels || result.reuseSurface || result.pixelTargets?.targets.length === 0)) {
            result.probeId = ++next;
            probes.set(next, prepare());
        }
        return result;
    };
    scan.cleanup = id => {
        const probe = probes.get(id);
        probes.delete(id);
        probe?.cleanup();
    };
    scan.step = async (id, last) => {
        const result = await probes.get(id).run(last);
        if (result.done) scan.cleanup(id);
        return result;
    };
    return scan;
`);

export async function inspectPageState(page, inspectOptions = {}) {
    const options = {
        slopCopy: Boolean(inspectOptions.slopCopy),
        pixels: Boolean(inspectOptions.pixels),
        scroll: Boolean(inspectOptions.scroll),
        state: inspectOptions.state,
        editor: inspectOptions.editor,
        prepareOnIdle: inspectOptions.prepareOnIdle,
        surfaces: inspectOptions.surfaces,
        readLocal: Boolean(inspectOptions.readLocal),
        overlay: inspectOptions.overlay,
        focus: Boolean(inspectOptions.focus),
        protectEditing: Boolean(inspectOptions.protectEditing),
    };
    if (inspectOptions.tracker) {
        options.tracker = inspectOptions.tracker;
        options.textWords = inspectOptions.textWords;
    }
    if (!page.evaluateHandle) return page.evaluate(INSPECT_PAGE_FN, options);
    // Navigation destroys the document handle. Retry once with the full
    // inspector so the first scan of a new URL also uses the pair sweep.
    return evaluateInspector(page, options, true);
}

async function evaluateInspector(page, options, canRetry) {
    let pending = inspectors.get(page);
    if (!pending) {
        pending = page.evaluateHandle(installInspector);
        inspectors.set(page, pending);
    }
    try {
        const inspector = await pending;
        const payload = await inspector.evaluate((inspect,args)=>{
            const report = inspect(args);
            if (!args.editor || report.fallback) return report;
            // Avoid Playwright wrapping every property of large reports. Fall
            // back to native serialization when JSON would drop a value.
            let exact = true;
            const packed = JSON.stringify(report,(_key,value)=>{
                if (value === undefined || typeof value === "number" &&
                    (!Number.isFinite(value) || Object.is(value,-0))) exact = false;
                return value;
            });
            return exact ? packed : report;
        },options);
        const result = typeof payload === "string" ? JSON.parse(payload) : payload;
        const id = result.probeId;
        if (id) {
            delete result.probeId;
            result.focusProbe = {
                step: last => inspector.evaluate((scan, args) => scan.step(args.id, args.last), { id, last }),
                cleanup: () => inspector.evaluate((scan, key) => scan.cleanup(key), id),
            };
        }
        return result;
    } catch (error) {
        if (inspectors.get(page) === pending) inspectors.delete(page);
        if (!/context was destroyed|different context|JSHandles can be evaluated only|Cannot find context/i.test(error.message)) throw error;
        if (options.tracker || options.editor) return { fallback: "document changed" };
        if (!canRetry) throw error;
        return evaluateInspector(page, options, false);
    }
}
