// Opt-in public app benchmark. New browser contexts, no saved sessions or submissions.
import { chromium } from "playwright-core";
import { isDeepStrictEqual } from "node:util";
import { writeFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { auditPage, createIncrementalAudit } from "../../src/playwright-bridge.mjs";
import { definition, project, templates, update } from "../../src/rules/store.mjs";

const [output, rounds = "1", only] = process.argv.slice(2);
if (!output || !Number.isInteger(+rounds) || +rounds < 1) throw Error("Pass the path for the JSON report");
const projectDir = mkdtempSync(join(tmpdir(),"loupe-live-"));
process.env.LOUPE_CACHE_DIR = join(projectDir,"cache");
const scope = project(projectDir);
mkdirSync(scope.rules,{recursive:true});
for (const name of Object.keys(templates)) {
    const rule = definition(name);
    writeFileSync(join(scope.rules,name+".json"), JSON.stringify(rule));
    for (let i=0;i<3;i++) update(scope,rule,"clean");
}
const apps = [
    ["todo","https://todomvc.com/examples/react/dist/",".todo-list > li","input.new-todo"],
    ["search","https://hn.algolia.com/","input.SearchInput","input.SearchInput"],
    ["form","https://react-hook-form.com/","input[name=firstName]","input[name=firstName]"],
    ["select","https://react-select.com/home","input.select__input","input.select__input"],
];
if (only && !apps.some(([name])=>name===only)) throw Error('Unknown app');
const browser = await chromium.launch({channel:"chrome",args:[
    "--use-angle=d3d11","--enable-gpu","--ignore-gpu-blocklist","--disable-audio-output",
]});
const results = [];
const save = () => writeFileSync(output,JSON.stringify(results,null,2));
async function run([app,url,selector,field],round) {
    const page = await browser.newPage({viewport:{width:1280,height:720},locale:"en-US"});
    const row = {app,round,samples:[]};
    results.push(row);
    const options = {projectDir,noReceipt:true};
    const session = createIncrementalAudit(page,selector,options);
    page.setDefaultTimeout(7000);
    try {
        await page.goto(url,{waitUntil:"domcontentloaded",timeout:25000});
        const input = page.locator(field).first();
        await input.waitFor();
        await input.scrollIntoViewIfNeeded();
        const add = async text => {
            await input.fill(text);
            await input.press("Enter");
        };
        if (app==="todo") {
            for (const label of ["Review a bill","Pay for lunch","Check inbox"]) await add(label);
        } else await input.focus();
        await page.waitForTimeout(1400);
        // The first Playwright capture finishes finite entrance animations.
        // Settle those before comparing two reads of the same rendered UI.
        await page.screenshot({animations:"disabled"});
        row.react = await page.evaluate(()=>[...document.querySelectorAll("body *")].some(node=>
            Object.keys(node).some(key=>key.startsWith("__reactFiber") || key.startsWith("__reactInternal"))));
        if (!row.react) throw Error("Missing React runtime");
        const scan = async label => {
            await page.waitForTimeout(app==="search"?1150:400);
            const focus = await page.evaluateHandle(()=>{
                const node = document.activeElement;
                const editing = node?.matches("input,textarea") && node.selectionStart != null;
                const state = () => [node.value,node.selectionStart,node.selectionEnd,node.selectionDirection,node.scrollLeft,node.scrollTop];
                const previous = JSON.stringify(state());
                return {editing, unchanged:()=>!editing || (document.activeElement===node && JSON.stringify(state())===previous)};
            });
            const start = performance.now();
            const delta = await session.scan();
            const elapsed = performance.now()-start;
            const intact = await focus.evaluate(value=>value.unchanged());
            // The pixel probe can restart short transitions during cleanup.
            await page.evaluate(async () => {
                const running = document.getAnimations().filter(a=>a instanceof CSSTransition && a.playState==="running");
                if (running.length) await Promise.race([
                    Promise.allSettled(running.map(a=>a.finished)),new Promise(done=>setTimeout(done,500)),
                ]);
            });
            const tick = performance.now();
            const full = await auditPage(page,options);
            const total = performance.now()-tick;
            const editing = await focus.evaluate(value=>value.editing);
            const preserved = intact && await focus.evaluate(value=>value.unchanged());
            await focus.dispose();
            const checks = {
                findings:isDeepStrictEqual(delta.findings,full.findings),
                warnings:isDeepStrictEqual(delta.warnings,full.warnings),
                passed:delta.passed===full.passed,
                viewports:isDeepStrictEqual(delta.result.viewports,full.result.viewports),
                focus:delta.focusDeferred===full.focusDeferred,
            };
            const sample = {label,mode:delta.mode,path:delta.path,reason:delta.reason,scan:elapsed,full:total,editing,preserved,
                scanned:delta.scanned,changed:delta.changed,checks,equal:Object.values(checks).every(Boolean),
                findings:full.findings.map(item=>item.kind),warnings:full.warnings.map(item=>item.kind)};
            if (!sample.equal) {
                const first = [...full.findings,...full.warnings];
                const second = [...delta.findings,...delta.warnings];
                const index = first.findIndex((item,i)=>!isDeepStrictEqual(item,second[i]));
                console.log("difference",index,first[index]?.kind,second[index]?.kind,JSON.stringify(checks));
            }
            if (label==="setup") row.setup=sample;
            else row.samples.push(sample);
            console.log(app,label,sample.mode,Math.round(elapsed),sample.reason||sample.path||"",sample.equal,preserved,editing);
            save();
        };
        await scan("setup");
        if (app==="todo") {
            await add("Call Sam");
            await scan("append");
            await page.locator("li .toggle").first().click();
            await scan("toggle");
            await page.locator(".todo-list label").nth(1).dblclick();
            await scan("editing");
            await page.keyboard.press("Escape");
            await scan("escape");
            const editor=page.locator("input.edit");
            if (!await editor.isVisible()) await page.locator(".todo-list label:visible").nth(1).dblclick();
            await editor.fill("Draft note");
            await editor.evaluate(node=>node.setSelectionRange(1,5,"backward"));
            await scan("selection");
            await editor.press("End");
            await editor.press("s");
            await scan("type");
            await editor.press("Enter");
            await scan("commit");
        } else {
            const text = {search:"browser",form:"Olivia",select:"blue"}[app];
            await input.fill(text);
            await scan("fill");
            await input.evaluate(node=>node.setSelectionRange(1,3,"backward"));
            await scan("selection");
            await input.press("End");
            await input.press("Backspace");
            await scan("backspace");
            await input.fill("");
            await scan("clear");
        }
    } catch (error) {
        row.error=error.message.slice(0,150);
        console.log(app,row.error);
    } finally {
        save();
        await session.dispose();
        await page.close();
    }
}
try {
    for (let round=0;round<Number(rounds);round++) {
        for (const app of apps) if (!only || only===app[0]) await run(app,round);
    }
    if (results.some(row=>row.error || [row.setup,...row.samples].some(sample=>!sample.equal || !sample.preserved))) process.exitCode=1;
} finally {
    await browser.close();
    rmSync(projectDir,{recursive:true,force:true});
}
