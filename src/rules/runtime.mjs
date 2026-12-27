import { readScene } from "./scene.mjs";
import { project, scopeKey, loadRules, status, templates, matches, remember, update, withLock } from "./store.mjs";

export function setupRules(options) {
    const scope = project(options.projectDir);
    const rules = loadRules(scope);
    const noReceipt = options.noReceipt || process.env.LOUPE_NO_RECEIPT === "1";
    const capture = !noReceipt && (!process.env.NODE_TEST_CONTEXT || Boolean(process.env.LOUPE_CACHE_DIR));
    if (!capture && !rules.length) return null;
    const stages = new Map(rules.map(rule => [rule.template,status(scope,rule).stage]));
    return { scope, rules, stages, capture, noReceipt, scenes: [] };
}

export async function inspectRules(page, runtime, report, ignore, state = "base") {
    if (!runtime) return;
    const scene = report.localScene ?? await page.evaluate(readScene);
    runtime.scenes.push({ ...scene, state });
    for (const rule of runtime.rules) {
        const kind = "local-" + rule.template;
        if (ignore.has(kind)) continue;
        const stage = runtime.stages.get(rule.template);
        if (stage === "disabled" || stage === "superseded") continue;
        if (report.findings.some(item => item.kind === rule.template) ||
            report.warnings.some(item => item.kind === rule.template)) {
            runtime.superseded ??= new Set();
            runtime.superseded.add(rule.template);
            continue;
        }
        const bucket = stage === "finding" ? report.findings : report.warnings;
        for (const fact of scene.facts.filter(fact => matches(rule,fact)).slice(0,10)) {
            const [left,top,width,height] = fact.box;
            bucket.push({
                kind, element: rule.template, box: {left,top,width,height},
                message: templates[rule.template].message + " (" + rule.test.metric + " = " + fact.value + ")",
                evidence: {schemaVersion:1, state, viewport:scene.viewport, metric:rule.test.metric,
                    threshold:rule.test.threshold, value:fact.value},
            });
        }
    }
}

export function finalizeRules(runtime, url, passed, ignored = []) {
    if (!runtime || runtime.noReceipt || !runtime.scenes.length) return;
    const {scope, rules, scenes} = runtime;
    const pending = rules.filter(rule => runtime.stages.get(rule.template) === "canary" ||
        runtime.superseded?.has(rule.template));
    if (!pending.length && !(passed && runtime.capture)) return;
    withLock(scope, () => {
        for (const rule of pending) {
            if (ignored.includes("local-" + rule.template)) continue;
            if (runtime.superseded?.has(rule.template)) {
                update(scope,rule,"supersede");
                continue;
            }
            const candidates = scenes.flatMap(scene=>scene.facts).filter(fact=>fact.template === rule.template);
            if (!candidates.length || scenes.some(scene=>!scene.complete)) continue;
            if (candidates.some(fact => matches(rule,fact))) update(scope,rule,"hit");
            else if (passed) update(scope,rule,"clean");
        }
        if (passed && runtime.capture) remember(scope,scopeKey(url),scenes);
    });
}
