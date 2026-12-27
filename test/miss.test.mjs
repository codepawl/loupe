import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { auditPage, createIncrementalAudit, startMiss, finishMiss, exportMiss, manageRules } from "../src/index.mjs";
import { definition, project, history, scopeKey, loadRules } from "../src/rules/store.mjs";
import { readScene } from "../src/rules/scene.mjs";
import { createMcpHandler } from "../src/mcp.mjs";
import { launchBrowser, loadPlaywright } from "../src/browser.mjs";

const root = fs.mkdtempSync(path.join(os.tmpdir(),"loupe-miss-"));
process.env.LOUPE_CACHE_DIR = path.join(root,"cache");
delete process.env.LOUPE_NO_RECEIPT;
let browser;
before(async () => { browser = await launchBrowser(loadPlaywright([process.cwd()])); });
after(async () => {
    await browser?.close();
    fs.rmSync(root,{recursive:true,force:true});
});
function workspace(name) {
    const directory = path.join(root,name);
    fs.mkdirSync(directory);
    return {projectDir:directory};
}
const dialog = '<dialog open style="padding:0;overflow:hidden;width:200px"><button style="display:block;width:80px;height:40px;margin-left:136px">Private content</button></dialog>';
const form = '<input style="background:white" placeholder="Private content"><style>input::placeholder{color:#aaa;opacity:1}</style>';
const row = '<div style="display:flex;width:260px;font:16px/20px Arial"><p style="width:58px">' +
    "Private ".repeat(12) + '</p><button>Settings</button></div>';
for (const [name,html,css] of [
    ["action-clip",dialog,"button{margin-left:110px!important}"],
    ["hint-contrast",form,"input::placeholder{color:black!important}"],
    ["squeezed-copy",row,"p{width:175px!important}"],
]) {
    test(name + " verifies fixes, replays exports and promotes on three applicable runs",async () => {
        const scope = workspace(name);
        const page = await browser.newPage();
        try {
            await page.setContent(html);
            const miss = await startMiss(page,{...scope,crops:false});
            assert.equal(miss.template,name);
            assert.ok(!fs.readFileSync(path.join(miss.dir,"before.json"),"utf8").includes("Private"));
            const args = {...scope,id:miss.id};
            await assert.rejects(finishMiss(page,args),/still fail/);
            await page.setContent("<p>Unrelated</p>");
            await assert.rejects(finishMiss(page,args),/disappeared/);
            await page.setContent(html);
            const fix = await page.addStyleTag({content:css});
            const verified = await finishMiss(page,args);
            assert.equal(verified.stage,"canary");
            assert.ok(verified.gate.applicable > 0);
            assert.ok(verified.gate.corpus >= 152);
            const state = () => manageRules({...scope,action:"list"})[0];
            await auditPage(page,{...scope,noReceipt:true});
            assert.equal(state().clean,0);
            await fix.evaluate(node => node.remove());
            const warn = await auditPage(page,scope);
            assert.ok(warn.warnings.some(item => item.kind === "local-"+name));
            await page.setContent("<p>No matching UI</p>");
            await auditPage(page,scope);
            assert.equal(state().clean,0);
            await page.setContent(html);
            const restored = await page.addStyleTag({content:css});
            for (let i = 0; i < 3; i++) await auditPage(page,scope);
            assert.equal(state().stage,"finding");
            await restored.evaluate(node => node.remove());
            assert.ok((await auditPage(page,scope)).findings.some(item => item.kind === "local-"+name));
            const other = workspace(name+"-other");
            assert.ok(!(await auditPage(page,other)).findings.some(item => item.kind === "local-"+name));
            const {output} = exportMiss(args);
            const clean = fs.readFileSync(path.join(output,"index.html"),"utf8");
            assert.doesNotMatch(clean,/Private|https?:|script|data:/);
            await page.setContent(clean);
            assert.ok((await auditPage(page,scope)).findings.some(item => item.kind === "local-"+name));
            for (const stage of ["finding","canary","disabled"]) {
                assert.equal(manageRules({...scope,action:"dismiss",template:name}).stage,stage);
            }
            const handler = createMcpHandler({cwd:scope.projectDir});
            const reply = await handler.handleMessage({jsonrpc:"2.0",id:1,method:"tools/call",
                params:{name:"loupe_rules",arguments:{action:"list"}}});
            assert.equal(JSON.parse(reply.result.content[0].text)[0].stage,"disabled");
        } finally {
            await page.close();
        }
    });
}

test("history keeps five numeric scenes and supports a late capture without text", async () => {
    const scope = workspace("late");
    const page = await browser.newPage();
    try {
        await page.setContent(form);
        for (let i=0;i<7;i++) await auditPage(page,scope);
        const samples = history(project(scope.projectDir),scopeKey(page.url()));
        assert.equal(samples.length,5);
        assert.doesNotMatch(JSON.stringify(samples),/Private|placeholder|input|about:blank/);
        await page.addStyleTag({content:"input::placeholder{color:black!important}"});
        const miss = await startMiss(page,{...scope,recent:true});
        assert.equal(miss.source,"history");
        assert.equal((await finishMiss(page,{...scope,id:miss.id})).stage,"canary");
    } finally {
        await page.close();
    }
});

test("a recent conflict needs a second verified pair before activation", async () => {
    const scope = workspace("conflict");
    const page = await browser.newPage();
    try {
        await page.setContent(form);
        await auditPage(page,scope);
        await page.setContent(form.replace("#aaa","#bbb"));
        const first = await startMiss(page,{...scope,crops:false});
        const fix = "input::placeholder{color:black!important}";
        await page.addStyleTag({content:fix});
        await assert.rejects(finishMiss(page,{...scope,id:first.id}),/previous project snapshot/);
        assert.deepEqual(manageRules({...scope,action:"list"}),[]);
        await page.setContent(form);
        const second = await startMiss(page,{...scope,crops:false});
        const args = {...scope,id:second.id,also:first.id};
        await page.setContent("<section>" + form + "</section>");
        await page.addStyleTag({content:fix});
        await assert.rejects(finishMiss(page,args),/disappeared/);
        await page.setContent(form);
        await page.addStyleTag({content:fix});
        assert.equal((await finishMiss(page,args)).gate.pairs,2);
        await page.setContent('<div data-loupe-ignore="local-hint-contrast">' + form + '</div>');
        assert.deepEqual((await page.evaluate(readScene)).facts,[]);
    } finally {
        await page.close();
    }
});

test("incremental tracks local controls outside dirty rows and counts each public scan once", async () => {
    const scope = workspace("incremental-local");
    const {rules} = project(scope.projectDir);
    fs.mkdirSync(rules,{recursive:true});
    const templates = ["action-clip","hint-contrast","squeezed-copy"];
    for (const template of templates) {
        fs.writeFileSync(path.join(rules,template+".json"),JSON.stringify(definition(template)));
    }
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"article",scope);
    try {
        await page.setContent('<style>article{height:40px}#search::placeholder{color:black;opacity:1}</style>' +
            '<div role="dialog" aria-modal="false" style="overflow:hidden;width:200px"><button id="save" style="width:80px;display:block">Save</button></div>' +
            '<input id="search" placeholder="Search" style="background:white">' +
            '<div style="display:flex;height:260px;align-items:start;font:16px/20px Arial"><p id="note" style="width:250px">' +
            "Sample ".repeat(10) + '</p><button>Apply</button></div>' +
            '<article><span>Stock</span></article>'.repeat(12));
        const status = () => manageRules({...scope,action:"list"});
        assert.equal((await session.scan()).mode,"full");
        assert.ok(status().every(item=>item.clean===1));
        for (const scan of await Promise.all([session.scan(),session.scan()])) assert.equal(scan.mode,"incremental");
        assert.ok(status().every(item=>item.stage==="finding"));
        const verify = async expected => {
            const delta = await session.scan();
            assert.equal(delta.mode,"incremental",delta.reason);
            const full = await auditPage(page,{...scope,noReceipt:true});
            assert.deepEqual(delta.result.viewports,full.result.viewports);
            assert.deepEqual(delta.findings.filter(item=>item.kind.startsWith("local-")).map(item=>item.kind).sort(),
                expected.map(name=>"local-"+name).sort());
        };
        await page.evaluate(()=>document.querySelector("#save").style.marginLeft="150px");
        await verify(templates.slice(0,1));
        await page.evaluate(()=>document.styleSheets[0].cssRules[1].style.color="#aaa");
        await verify(templates.slice(0,2));
        await page.evaluate(()=>document.querySelector("#note").style.width="64px");
        await verify(templates);
        manageRules({...scope,action:"disable",template:"squeezed-copy"});
        await verify(templates.slice(0,2));
        await page.evaluate(()=>document.body.append(document.createElement("br")));
        const fallback = await session.scan();
        assert.equal(fallback.mode,"full");
        assert.deepEqual(fallback.result.viewports,(await auditPage(page,{...scope,noReceipt:true})).result.viewports);
    } finally {
        await session.dispose();
        await page.close();
    }
});

test("local checks follow scroll past 300 controls and retain unedited visible rows", async () => {
    const scope = workspace("scroll-local");
    const {rules} = project(scope.projectDir);
    fs.mkdirSync(rules,{recursive:true});
    fs.writeFileSync(path.join(rules,"hint-contrast.json"),JSON.stringify(definition("hint-contrast")));
    const page = await browser.newPage();
    const options = {...scope,noReceipt:true};
    const session = createIncrementalAudit(page,"article",options);
    try {
        await page.setContent('<style>article{height:60px}input{background:white}input::placeholder{opacity:1;color:black}#late::placeholder{color:#aaa}</style>' +
            Array.from({length:340},(_,index)=>'<article><input aria-label="Price '+index+'" id="'+(index===324?"late":"field"+index)+'" placeholder="Price"></article>').join(""));
        await session.scan();
        await page.locator("#late").evaluate(node=>node.scrollIntoView({block:"center"}));
        const reset = await session.scan();
        assert.equal(reset.mode,"full");
        assert.ok(reset.warnings.some(item=>item.kind==="local-hint-contrast"));
        for (const color of ["black","#aaa"]) {
            await page.evaluate(value=>document.styleSheets[0].cssRules[3].style.color=value,color);
            const delta = await session.scan();
            assert.equal(delta.mode,"incremental",delta.reason);
            const full = await auditPage(page,options);
            assert.deepEqual(delta.result.viewports,full.result.viewports);
            assert.equal(delta.warnings.some(item=>item.kind==="local-hint-contrast"),color!=="black");
        }
        // Repeated search fields have a page-wide duplicate count. Local
        // recapture must defer to full rather than report a partial count.
        await page.evaluate(()=>{
            for (const input of document.querySelectorAll("input")) input.placeholder = "Search";
        });
        await session.scan();
        const globalReport = await session.scan();
        assert.equal(globalReport.mode,"full");
        assert.ok(globalReport.warnings.some(item=>item.kind==="duplicate-control"));
        assert.deepEqual(globalReport.result.viewports,(await auditPage(page,options)).result.viewports);
    } finally {
        await session.dispose();
        await page.close();
    }
});

test("real app controls distinguish hidden sprite text, reserved input space and clipped hints", async () => {
    const page = await browser.newPage();
    try {
        await page.setContent(`<style>
            .icon{display:block;text-indent:-9999px;background-image:linear-gradient(red,red);width:20px;height:20px;overflow:hidden}
            button{background:blue;padding:10px}
            section{position:relative;width:400px}
            input{padding:10px 120px 10px 24px;box-sizing:border-box;width:400px;font:16px monospace}
            div{position:absolute;right:10px;top:10px}
            aside{position:absolute;left:-300px;width:280px}
            </style><button><span class="icon">Search</span></button>
            <aside><a href="/">Desktop drawer</a></aside>
            <section><input placeholder="This hint fits in the box"><div><a href="/">Logo</a></div></section>
            <nav>${"<li><a href='/'>A directory entry</a></li>".repeat(15)}</nav>`);
        const kinds = async () => {
            const result = await auditPage(page);
            return [...result.warnings,...result.findings].map(item=>item.kind);
        };
        const clean = await kinds();
        for (const kind of ["cramped-spacing","silent-truncation","overlap","viewport-clip","placeholder-clipped","bad-control-wrap"]) {
            assert.ok(!clean.includes(kind),kind);
        }
        await page.evaluate(()=>{
            document.querySelector("input").style.paddingRight = "0px";
            document.querySelector("aside").style.left = "-30px";
            document.querySelector("input").placeholder = "Very long placeholder ".repeat(5);
            document.body.insertAdjacentHTML("beforeend",'<button style="padding:0;width:10px;height:10px">+</button>'.repeat(32));
        });
        const broken = await kinds();
        for (const kind of ["overlap","viewport-clip","placeholder-clipped"]) assert.ok(broken.includes(kind),kind);
    } finally {
        await page.close();
    }
});

test("transparent input layer above a painted canvas is not a blank drawing", async () => {
    const page = await browser.newPage();
    try {
        await page.setContent('<style>canvas{position:absolute;inset:0}#paint{pointer-events:none}</style><canvas id="paint"></canvas><canvas id="input"></canvas>');
        const blank = async () => (await auditPage(page)).warnings.filter(item=>item.kind==="blank-canvas");
        assert.equal((await blank()).length,2);
        await page.evaluate(()=>document.querySelector("#paint").getContext("2d").fillRect(0,0,300,150));
        assert.equal((await blank()).length,0);
        await page.evaluate(()=>document.querySelector("#input").style.left="310px");
        assert.deepEqual((await blank()).map(item=>item.selector),["#input"]);
    } finally {
        await page.close();
    }
});

test("focus transition: the final border change counts, a static border does not", async () => {
    const page = await browser.newPage();
    try {
        await page.setContent('<style>button{outline:none;border:1px solid #ddd;transition:border-color 100ms}#good:focus-visible{border-color:black}</style><button id="good">Settings</button><button id="bad">Other</button>');
        const result = await auditPage(page);
        assert.deepEqual(result.warnings.filter(item=>item.kind==="focus-visible").map(item=>item.selector),["#bad"]);
    } finally {
        await page.close();
    }
});

test("a horizontally scrollable tab strip is not clipped", async () => {
    const page = await browser.newPage();
    try {
        await page.setContent(dialog.replace("overflow:hidden","overflow:auto"));
        assert.equal((await page.evaluate(readScene)).facts.length,0);
    } finally {
        await page.close();
    }
});

test("reject executable or app-specific rule fields and unsafe case IDs", () => {
    const scope = workspace("invalid");
    const target = project(scope.projectDir);
    fs.mkdirSync(target.rules,{recursive:true});
    for (const extra of [{script:"throw Error()"}, {selector:"#save"}, {test:{metric:"width"}}]) {
        fs.writeFileSync(path.join(target.rules,"action-clip.json"),JSON.stringify({
            schemaVersion:1,template:"action-clip",test:{metric:"hiddenWidthPx",op:"gte",threshold:4},...extra,
        }));
        assert.throws(()=>loadRules(target),/versioned template/);
    }
    assert.throws(()=>exportMiss({...scope,id:"../../other"}),/miss ID/);
});
