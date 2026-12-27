import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { chromium } from "playwright-core";
import { auditPage, createIncrementalAudit } from "../../src/playwright-bridge.mjs";
import { content } from "./pages.mjs";

import { tmpdir } from "node:os";
import { join } from "node:path";
import { definition, project, templates, update } from "../../src/rules/store.mjs";

const [output, mode] = process.argv.slice(2);
const local = mode?.startsWith("local");
const smoke = mode?.endsWith("smoke");
const options = {};
let workspace;
if (local) {
    workspace = mkdtempSync(join(tmpdir(),"loupe-bench-"));
    process.env.LOUPE_CACHE_DIR = join(workspace,"cache");
    options.projectDir = workspace;
    options.noReceipt = mode.includes("readonly");
    const scope = project(workspace);
    mkdirSync(scope.rules,{ recursive:true });
    for (const name of Object.keys(templates)) {
        const rule = definition(name);
        writeFileSync(join(scope.rules,name + ".json"),JSON.stringify(rule));
        for (let i = 0; i < 3; i++) update(scope,rule,"clean");
    }
}

function withLocalControls(html) {
    const controls = `<div role="dialog" aria-modal="false" style="overflow:hidden;width:200px"><button id="save">Save</button></div>
        <input id="hint" placeholder="Search" style="background:white">
        <div style="display:flex;align-items:start;height:200px;font:16px/20px Arial"><p id="copy">${"Sample ".repeat(10)}</p><button>Apply</button></div>
        <span>End</span>`;
    return html.replace("<article",controls + "<article").replace("</style>",`
        #save{display:block;margin-left:150px}
        #hint::placeholder{opacity:1;color:#aaa}
        #copy{width:65px;margin:0}
        </style>`);
}

const browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-audio-output"],
});
const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
});

const results = [];
function summarize(samples, key) {
    const values = samples.map(sample => sample[key]).sort((a, b) => a - b);
    const middle = Math.floor(values.length / 2);
    return {
        median: (values[middle] + values[Math.floor((values.length - 1) / 2)]) / 2,
        p95: values[Math.ceil(.95 * values.length) - 1],
        under20: values.filter(value => value < 20).length,
    };
}
const shape = ({ findings, warnings, passed, result }) => ({
    findings,
    warnings,
    passed,
    base: result.viewports[0].base,
});

async function run(type) {
    const page = await context.newPage();
    await page.setContent(local ? withLocalControls(content(type,9993)) : content(type,10000));
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator("body *").count(), 10000);
    const session = createIncrementalAudit(page, "body > article", options);
    const start = performance.now();
    const seed = await session.scan();
    const setup = performance.now() - start;
    if (local) {
        for (const name of Object.keys(templates)) assert(seed.findings.some(item=>item.kind==="local-"+name),name);
    }
    const samples = [];
    const row = { type, setup, reason: seed.reason, local, noReceipt: Boolean(options.noReceipt), samples };
    results.push(row);
    console.log(type, "setup", Math.round(setup), seed.reason);
    const edits = [
        ["#dim", "color", "black", "", "contrast-check"],
        ["#clip", "width", "310px", "", "clipped-content"],
        ["#pay", "margin-left", "0px", "", "overlap"],
        ["#cover", "pointer-events", "none", "", "click-intercepted"],
        ["#tiny", "width", "44px", "", "crowded-targets"],
        ["#row2 > :last-child", "color", "#eee", "", "contrast-check"],
        ["#row997 > :last-child", "font-size", "8px", ""],
        ["#row1988 > :last-child", "background-color", "rgb(120, 170, 210)", ""],
    ];
    edits.push(["#dim", "color", "black", "rgb(238, 238, 238)", "contrast-check", "rule"]);
    if (local) edits.unshift(
        ["#save","margin-left","100px","","local-action-clip"],
        ["#hint::placeholder","color","black","rgb(170, 170, 170)","local-hint-contrast","rule"],
        ["#copy","width","220px","","local-squeezed-copy"],
    );
    if (type !== "text") edits.push(["#row1597 > :last-child", "height", "17px", "", "tiny-target"]);
    if (type === "dense") edits.push(["#row4 > :nth-child(2)", "margin-left", "-30px", "", "overlap"]);
    for (let round = 0; round < (smoke ? 1 : 3); round++) {
        for (const [selector, property, value, original, kind, source = "inline"] of edits) {
            for (const css of [value, original]) {
                const t = performance.now();
                await page.evaluate(
                    ([selector, property, css, source]) => {
                        const target =
                            source === "rule"
                                ? [...document.styleSheets[0].cssRules].find((rule) => rule.selectorText === selector)
                                : document.querySelector(selector);
                        if (css) target.style.setProperty(property, css);
                        else target.style.removeProperty(property);
                    },
                    [selector, property, css, source],
                );
                const updated = performance.now();
                const delta = await session.scan();
                const end = performance.now();
                const full = await auditPage(page,options);
                const elapsed = performance.now() - end;
                assert.deepEqual(shape(delta), shape(full), [type, selector, property, css].join(" "));
                const issues = [...full.findings, ...full.warnings];
                const count = issues.filter((item) => item.kind === kind).length;
                const initial = [...seed.findings, ...seed.warnings].filter((item) => item.kind === kind).length;
                if (kind && css !== original) assert.notEqual(count, initial, selector + " should change " + kind);
                if (css === original) assert.deepEqual(shape(full), shape(seed));
                assert.equal(delta.mode, "incremental", delta.reason);
                const sample = {
                    round,
                    source,
                    selector,
                    property,
                    css,
                    mode: delta.mode,
                    reason: delta.reason,
                    scanned: delta.scanned,
                    edit: updated - t,
                    scan: end - updated,
                    total: end - t,
                    full: elapsed,
                    issues: issues.length,
                };
                samples.push(sample);
                if (smoke)
                    console.log(
                        selector,
                        css,
                        delta.mode,
                        delta.reason || "",
                        delta.scanned,
                        Math.round(end - t),
                        issues.length,
                    );
                writeFileSync(output, JSON.stringify(results, null, 2));
            }
        }
    }
    console.log(type, samples.length, "edits and reversals", {
        scan: summarize(samples, "scan"),
        editAndScan: summarize(samples, "total"),
        full: summarize(samples, "full"),
    });
    const globalStart = performance.now();
    await page.evaluate(() => {
        document.styleSheets[0].cssRules[1].style.height = "64px";
    });
    const globalResult = await session.scan();
    row.global = { mode: globalResult.mode, reason: globalResult.reason, total: performance.now() - globalStart };
    assert.equal(globalResult.mode, "full");
    assert.deepEqual(shape(globalResult), shape(await auditPage(page,options)));
    writeFileSync(output, JSON.stringify(results, null, 2));
    await session.dispose();
    await page.close();
}
try {
    for (const type of smoke ? ["mixed"] : ["mixed", "text", "dense"]) await run(type);
} finally {
    await browser.close();
    if (workspace) rmSync(workspace,{recursive:true,force:true});
}
