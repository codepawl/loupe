import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";

export const templates = Object.freeze({
    "squeezed-copy": { metric: "narrowLines", op: "gte", threshold: 8, message: "Adjacent controls squeeze text into a narrow column" },
    "action-clip": { metric: "hiddenWidthPx", op: "gte", threshold: 4, message: "A dialog clips a visible action horizontally" },
    "hint-contrast": { metric: "contrastRatio", op: "lt", threshold: 4.5, message: "Placeholder text has low contrast against its background" },
});
const hash = value => createHash("sha256").update(value).digest("hex");
export function definition(template) {
    if (typeof template !== 'string' || !Object.hasOwn(templates, template)) throw Error("Unsupported rule template");
    const { metric, op, threshold } = templates[template];
    return { schemaVersion: 1, template, test: { metric, op, threshold } };
}
export function validate(rule) {
    const expected = definition(rule?.template);
    if (Object.keys(rule).length !== 3 || rule.schemaVersion !== 1 || !rule.test ||
        Object.keys(rule.test).length !== 3 || Object.entries(expected.test).some(([key,value]) => rule.test[key] !== value)) {
        throw Error("Rule must contain only the versioned template and numeric test");
    }
    return expected;
}
export function matches(rule, fact) {
    return fact.template === rule.template && (rule.test.op === "lt" ? fact.value < rule.test.threshold : fact.value >= rule.test.threshold);
}
export function project(root = process.cwd()) {
    const directory = fs.realpathSync(root || process.cwd());
    const cache = path.join(process.env.LOUPE_CACHE_DIR || path.join(os.homedir(), ".cache", "loupe"), "snapshots", hash(directory));
    return { directory, cache, rules: path.join(directory, ".loupe", "rules") };
}
export function scopeKey(url) {
    const location = new URL(url);
    return hash(location.protocol === "file:" ? location.pathname : location.origin);
}
export function atomic(file, value) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temporaryPath = file + "." + randomUUID();
    try {
        fs.writeFileSync(temporaryPath, value, { mode: 0o600, flag: "wx" });
        fs.renameSync(temporaryPath, file);
    } finally {
        fs.rmSync(temporaryPath, { force: true });
    }
}
export function guardedRules(scope) {
    for (const dir of [path.dirname(scope.rules), scope.rules]) {
        if (fs.lstatSync(dir, {throwIfNoEntry:false})?.isSymbolicLink()) throw Error("Linked rule directory rejected");
    }
    return scope.rules;
}
export function loadRules(scope) {
    const dir = guardedRules(scope);
    if (!fs.existsSync(dir)) return [];
    const names = fs.readdirSync(dir).filter(name => name.endsWith(".json"));
    if (names.length > 32) throw Error("Too many local rules");
    return names.map(name => {
        const file = path.join(dir,name);
        const stat = fs.lstatSync(file);
        if (!stat.isFile() || stat.size > 4096) throw Error("Invalid rule file");
        const rule = validate(JSON.parse(fs.readFileSync(file,"utf8")));
        if (name !== rule.template + ".json") throw Error("Rule file must match its template");
        return rule;
    });
}
function activeState(scope, rule) {
    return path.join(scope.cache, hash(JSON.stringify(rule)) + ".json");
}
export function status(scope, rule) {
    const file = activeState(scope, rule);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,"utf8")) :
        { stage: "canary", clean: 0, dismissals: 0 };
}
export function withLock(scope, callback) {
    fs.mkdirSync(scope.cache, { recursive: true, mode: 0o700 });
    const lock = path.join(scope.cache,"write.lock");
    let handle;
    const deadline = Date.now() + 500;
    while (handle === undefined) {
        try {
            handle = fs.openSync(lock,"wx",0o600);
        } catch (error) {
            if (error.code !== "EEXIST" || Date.now() >= deadline) throw error;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);
        }
    }
    try {
        return callback();
    } finally {
        fs.closeSync(handle);
        fs.unlinkSync(lock);
    }
}
export function update(scope, rule, event) {
    const state = status(scope,rule);
    if (state.stage === "disabled" || state.stage === "superseded") return state;
    if (event === "supersede") state.stage = "superseded";
    else if (event === "dismiss") {
        state.dismissals++;
        state.clean = 0;
        if (state.dismissals >= 2) state.stage = "canary";
        if (state.dismissals >= 3) state.stage = "disabled";
    } else if (event === "disable") state.stage = "disabled";
    else if (state.stage === "canary") {
        state.clean = event === "clean" ? state.clean + 1 : 0;
        if (state.clean >= 3) state.stage = "finding";
    }
    atomic(activeState(scope,rule), JSON.stringify(state));
    return state;
}
function historyFiles(dir) {
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter(name=>name.endsWith(".ir.json.gz")).sort().reverse() : [];
}
export function history(scope, key) {
    const dir = path.join(scope.cache,key);
    return historyFiles(dir).slice(0,5).map(name => JSON.parse(gunzipSync(fs.readFileSync(path.join(dir,name)),
        { maxOutputLength: 1024 * 1024 })));
}
export function remember(scope,key,scenes) {
    const dir = path.join(scope.cache,key);
    const file = path.join(dir,Date.now() + "-" + randomUUID() + ".ir.json.gz");
    const payload = JSON.stringify({schemaVersion:1, scenes});
    if (Buffer.byteLength(payload) > 1024 * 1024) return;
    atomic(file,gzipSync(payload));
    for (const name of historyFiles(dir).slice(5)) fs.unlinkSync(path.join(dir,name));
}
