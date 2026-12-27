import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { readScene } from "./scene.mjs";
import { definition, validate, matches, scopeKey, history, atomic, withLock, project, guardedRules, loadRules, status, update } from "./store.mjs";
import { buildVariantReviewHtml } from "../taste.mjs";

function caseDirectory(scope, id) {
    if (!/^[a-f0-9]{8}-[a-f0-9-]{27}$/.test(id)) throw Error("Expected a miss ID");
    return path.join(scope.cache,"cases",id);
}

function checkPair(rule, before, after) {
    if (!before.complete || !after.complete) throw Error("Incomplete scene. Narrow the capture before retrying.");
    if (String(before.viewport) !== String(after.viewport)) throw Error("Different viewports");
    const relevant = scene => scene.facts.filter(fact => fact.template === rule.template);
    const original = relevant(before);
    const current = relevant(after);
    if (!original.some(fact => matches(rule,fact))) throw Error("Before did not reproduce the rule");
    if (current.length < original.length || original.some(fact => !current.some(next => next.slot === fact.slot)) || current.some(fact => matches(rule,fact))) {
        throw Error("Targets disappeared or still fail after the edit");
    }
}

function falsify(rule, verified, recent) {
    const corpus = JSON.parse(gunzipSync(fs.readFileSync(new URL("./clean.json.gz", import.meta.url))));
    const applicable = corpus.filter(facts => facts.some(fact => fact.template === rule.template));
    if (!applicable.length || corpus.some(facts => facts.some(fact => matches(rule,fact)))) {
        throw Error("Rule lacks clean coverage or matched the clean corpus");
    }
    const signature = scene => JSON.stringify([scene.viewport, scene.facts
        .filter(fact => matches(rule,fact)).map(fact => [fact.slot,fact.value])]);
    const confirmed = new Set(verified.map(signature));
    const negatives = recent.flatMap(record => record.scenes)
        .filter(scene => !confirmed.has(signature(scene)));
    if (negatives.some(scene => scene.facts.some(fact => matches(rule,fact)))) {
        const conflict = negatives.find(scene => scene.facts.some(fact => matches(rule,fact)));
        throw Error("Rule also matches a previous project snapshot at " + conflict.viewport.join("x") +
            ". Verify that state separately and link this pair with --also <id>.");
    }
    return { pairs: verified.length, corpus: corpus.length, applicable: applicable.length, recent: negatives.length };
}

// Rebuild only the primitive that reproduces the numeric defect. Never copy
// HTML, screenshots, selectors, URLs or original user text into an export.
function fixture(template,value) {
    const base = '<!doctype html><meta charset="utf-8"><title>UI regression</title>';
    if (template === "action-clip") {
        return base + '<dialog open style="overflow:hidden;width:200px;padding:0"><button style="display:block;width:80px;height:40px;margin-left:' +
            (120+Math.min(value,60)) + 'px">Action</button></dialog>';
    }
    if (template === "squeezed-copy") {
        return base + '<div style="display:flex;line-height:20px;font:16px/20px Arial"><p style="width:' +
            (value >= 8 ? 56 : 240) + 'px">' + 'Sample '.repeat(Math.min(32,Math.max(value,8))) + '</p><button>Action</button></div>';
    }
    const gray = Math.ceil(255*(1.055*((1.05/Math.max(1,value)-.05)**(1/2.4))-.055));
    const channel = Math.max(0,Math.min(255,gray));
    return base + '<style>input{background:white}input::placeholder{opacity:1;color:rgb(' +
        [channel,channel,channel].join(",") + ')}</style><input placeholder="Example">';
}

async function crop(page, dir, name, fact) {
    const [left,top,width,height] = fact.box;
    const x = Math.max(0,left-24);
    const y = Math.max(0,top-24);
    const bytes = await page.screenshot({clip:{ x, y, width:width+48, height:height+48 }});
    atomic(path.join(dir,name+".png"),bytes);
}

export async function startMiss(page, { projectDir, template, recent = false, crops = true } = {}) {
    const scope = project(projectDir);
    const key = scopeKey(page.url());
    const snapshots = history(scope,key);
    const before = recent ? snapshots.flatMap(item=>item.scenes).find(scene =>
        scene.facts.some(fact=>(!template || fact.template === template) && matches(definition(fact.template),fact))) :
        await page.evaluate(readScene);
    if (!template) {
        const detected = new Set(before?.facts.filter(fact=>matches(definition(fact.template),fact)).map(fact=>fact.template));
        if (detected.size !== 1) throw Error("No unique objective defect. Review the page and specify a supported template.");
        template = [...detected][0];
    }
    const rule = definition(template);
    const index = before?.facts.findIndex(fact => matches(rule,fact));
    if (!before?.complete || index < 0) throw Error("No complete matching scene. Capture the broken state first.");
    const id = randomUUID();
    const dir = caseDirectory(scope,id);
    const fact = before.facts[index];
    const capture = crops && !recent;
    if (capture) await crop(page,dir,"before",fact);
    atomic(path.join(dir,"before.html"),fixture(template,fact.value));
    atomic(path.join(dir,"before.json"),JSON.stringify({key,rule,before,index,capture}));
    return { id, template, value: fact.value, source: recent ? "history" : "live", dir };
}

export async function finishMiss(page, {projectDir,id,also} = {}) {
    const scope = project(projectDir);
    const dir = caseDirectory(scope,id);
    const {key,rule:raw,before,index,capture} = JSON.parse(fs.readFileSync(path.join(dir,"before.json")));
    const rule = validate(raw);
    if (key !== scopeKey(page.url())) throw Error("Origin changed");
    const after = await page.evaluate(readScene);
    checkPair(rule,before,after);
    atomic(path.join(dir,"pair.json"), JSON.stringify({after}));
    const verified = [before];
    if (also) {
        const otherDir = caseDirectory(scope,also);
        const other = JSON.parse(fs.readFileSync(path.join(otherDir,"before.json")));
        if (id === also || other.key !== key || validate(other.rule).template !== rule.template) {
            throw Error("Expected a separate case for the same origin and template");
        }
        checkPair(rule,other.before,JSON.parse(fs.readFileSync(path.join(otherDir,"pair.json"))).after);
        verified.push(other.before);
    }
    const gate = falsify(rule,verified,history(scope,key));
    const fixed = after.facts.find(fact => fact.template === rule.template && fact.slot === before.facts[index].slot);
    if (capture) {
        await crop(page,dir,"after",fixed);
        buildVariantReviewHtml({
            variants:["before","after"].map(name=>path.join(dir,name+".png")),
            labels:["Before","After"], outPath:path.join(dir,"review.html"),
        });
    }
    atomic(path.join(dir,"after.json"), JSON.stringify({ after, gate }));
    return withLock(scope, () => {
        const target = path.join(guardedRules(scope),rule.template+".json");
        if (fs.existsSync(target)) throw Error("Rule already exists. Review it with loupe rules list.");
        atomic(target, JSON.stringify(rule,null,2)+"\n");
        return {id, gate, before:before.facts[index].value, after:fixed.value, ...status(scope,rule), target};
    });
}

export function exportMiss({projectDir,id}) {
    const dir = caseDirectory(project(projectDir),id);
    const {rule:raw,before,index} = JSON.parse(fs.readFileSync(path.join(dir,"before.json")));
    const {after} = JSON.parse(fs.readFileSync(path.join(dir,"after.json")));
    const rule = validate(raw);
    checkPair(rule,before,after);
    const value = before.facts[index].value;
    if (!Number.isFinite(value)) throw Error("Invalid measurement");
    const output = path.join(dir,"export");
    atomic(path.join(output,"index.html"),fixture(rule.template,value));
    atomic(path.join(output,"rule.json"),JSON.stringify(rule,null,2));
    return { output };
}

export function manageRules({projectDir,action,template}) {
    const scope = project(projectDir);
    const rules = loadRules(scope);
    if (action === "list") return rules.map(rule => ({...rule,...status(scope,rule)}));
    const rule = rules.find(item => item.template === template);
    if (!rule || !["dismiss","disable"].includes(action)) throw Error("Expected list, dismiss or disable and an existing rule");
    return withLock(scope,()=>update(scope,rule,action));
}
