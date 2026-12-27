// Run with the React 18 production UMD bundles available to Node.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { auditPage, createIncrementalAudit } from "../../src/playwright-bridge.mjs";
import { definition, project, templates, update } from "../../src/rules/store.mjs";

const require = createRequire(import.meta.url);
const [output, rounds = "3", layout = "inventory"] = process.argv.slice(2);
const workspace = mkdtempSync(join(tmpdir(),"loupe-react-"));
process.env.LOUPE_CACHE_DIR = join(workspace,"cache");
delete process.env.LOUPE_NO_RECEIPT;
const scope = project(workspace);
mkdirSync(scope.rules,{ recursive:true });
for (const name of Object.keys(templates)) {
    const rule = definition(name);
    writeFileSync(join(scope.rules,name+".json"),JSON.stringify(rule));
    for (let i = 0; i < 3; i++) update(scope,rule,"clean");
}
const options = { projectDir:workspace };
const browser = await chromium.launch({channel:"chrome",args:[
    "--use-angle=d3d11","--enable-gpu","--ignore-gpu-blocklist","--disable-audio-output",
]});
const results = { layout, samples:[] };
const save = () => writeFileSync(output,JSON.stringify(results,null,2));
function mount({dense,deep}) {
    const {createElement:h,memo,useState} = React;
    const Row = memo(function Row({index,change}) {
        return h(dense?"li":"article",{id:"item"+index,className:change.live?"pulse":change.dim?"dim":""},
            h("b",null,change.name || "Stock"),
            deep && index === 4 ? h("input",{value:change.draft??"Draft",placeholder:"Price",className:change.hint?"faint":"",
                onChange:event=>window.change({draft:event.target.value})}) : h(dense?"button":"span",null,dense?"Open":"East"),
            h(dense?"button":"span",null,dense?"Copy":"Ready"),h("button",{style:{height:change.small?"14px":"38px"}},"Edit"),
            change.badge && h("span",null,"New"));
    });
    const clean = {};
    function App() {
        const [state,set] = useState({});
        window.change = value => ReactDOM.flushSync(()=>set(old=>({...old,...value})));
        const modal = state.dialog && ReactDOM.createPortal(
            h("div",{role:"dialog","aria-modal":"true","aria-label":"Edit stock"},
                h("input",{placeholder:"Price",className:state.hint?"faint":""}),
                h("div",{className:"row"},h("p",{style:{width:state.copy?"58px":"200px"}},"Sample ".repeat(10)),
                    h("button",null,"Apply")),
                h("button",{id:"save",style:{marginLeft:state.clip?"202px":"150px"}},"Save")),document.body);
        const items = Array.from({length:(deep?1998:1999)+(state.extra?1:0)},(_,index)=>h(Row,{index,key:index,change:index===4?state:clean}));
        if (deep) return ["main","section","div","article","div","section","div","div"].reduce(
            (child,tag)=>h(tag,null,child),h("ul",null,items));
        if (dense) return h(React.Fragment,null,h("header",null,h("b",null,"Tasks")),h("section",null,h("ul",null,items)),modal);
        return h(React.Fragment,null,h("header",null,h("b",null,"Inventory"),h("span",null,"Warehouse"),h("span",null,"Today")),items,modal);
    }
    const root = ReactDOM.createRoot(document.querySelector("#root"));
    ReactDOM.flushSync(()=>root.render(h(App)));
}
const actions = [
    ["dom","rename",{name:"New stock"}],["dom","insert child",{badge:true}],
    ["dom","remove child",{badge:false}],["dom","restore",{name:""}],
    ["dom","class on",{dim:true},"contrast-check"],["dom","class off",{dim:false}],
    ["dom","append row",{extra:true}],["dom","remove row",{extra:false}],
    ["style","shrink",{small:true},"tiny-target"],["style","restore",{small:false}],
    ["animation","start"],["animation","middle",null,"tiny-target"],["animation","end"],["animation","cancel"],
    ["animation","running",{live:true},"tiny-target"],["animation","stop",{live:false}],
    ["modal","open",{dialog:true}],["modal","clip",{clip:true},"local-action-clip"],
    ["modal","faint",{hint:true},"local-hint-contrast"],["modal","wrap",{copy:true},"local-squeezed-copy"],
    ["modal","repair",{clip:false,hint:false,copy:false}],["modal","close",{dialog:false}],
    ["global","resize"],["global","restore"],
];
try {
    const deep = layout === "editor";
    const dense = deep || layout === "tasks";
    const page = await browser.newPage(dense ? {viewport:{width:1280,height:720}} : {viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
    await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width"><style>
    body{margin:0;padding:16px;background:white;color:#161616;font:16px/20px Arial}
    article[id],li,header{display:flex;align-items:center;gap:12px;height:56px}
    ul{margin:0;padding:0}button{width:72px;height:38px} .dim b{color:#eee}
    @keyframes pulse{from{height:12px;opacity:.96}to{height:12px;opacity:1}}
    .pulse button{animation:pulse 800ms infinite alternate}
    [role=dialog]{position:fixed;z-index:3;top:80px;left:60px;width:250px;background:white;overflow:hidden}
    input{background:white;height:36px}input::placeholder{color:black;opacity:1}.faint::placeholder{color:#aaa}
    .row{display:flex;height:220px;align-items:start}p{margin:0}#save{display:block}
    </style><div id="root"></div>`);
    for (const name of ["react","react-dom"]) {
        const path = join(dirname(require.resolve(name)),"umd",name+".production.min.js");
        await page.addScriptTag({path});
    }
    await page.evaluate(mount,{deep,dense});
    if (deep) await page.locator("input").focus();
    results.react = await page.evaluate(()=>React.version);
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    assert.equal(await page.locator("body *").count(),10000);
    const session = createIncrementalAudit(page,dense ? "ul > li" : "#root > article",options);
    const start = performance.now();
    const seed = await session.scan();
    results.setup = performance.now()-start;
    results.reason = seed.reason;
    console.log("seed",results.setup,seed.reason,seed.findings.map(i=>i.kind),seed.warnings.map(i=>i.kind));
    for (let round=0; round<Number(rounds); round++) {
        const steps = deep ? [
            ["typing","select"],["typing","type"],["typing","clear",{draft:""}],
            ["typing","hint",{hint:true},"local-hint-contrast"],["typing","fill",{draft:"Draft"}],
            ["typing","reset",{hint:false}],...actions.slice(0,10),
        ] : actions;
        for (const [group,label,value,expected] of steps) {
            const begin = performance.now();
            await page.evaluate(({group,label,value})=>{
                if (label==="select") document.querySelector("input").setSelectionRange(1,4,"backward");
                else if (label==="type") window.change({draft:"New"});
                else if (group==="global") document.styleSheets[0].cssRules[1].style.height=label==="resize"?"64px":"56px";
                else if (group==="animation" && !value) {
                    if (label==="start") {
                        window.motion=document.querySelector("#item4 button").animate(
                            [{height:"38px"},{height:"12px"},{height:"38px"}],{duration:600,fill:"both"});
                        motion.pause();
                        motion.currentTime=0;
                    } else if (label==="cancel") motion.cancel();
                    else motion.currentTime=label==="middle"?300:600;
                } else window.change(value);
            },{group,label,value});
            if (label==="running") assert(await page.evaluate(()=>document.getAnimations().some(item=>item.playState==="running")));
            const tick = performance.now();
            const delta = await session.scan();
            const end = performance.now();
            const full = await auditPage(page,options);
            const elapsed = performance.now()-end;
            const kinds = [...full.findings,...full.warnings].map(item=>item.kind);
            const sample = {round,group,label,mode:delta.mode,reason:delta.reason,scanned:delta.scanned,
                scan:end-tick,total:end-begin,full:elapsed,kinds};
            results.samples.push(sample);
            console.log(group,label,delta.mode,delta.reason||"",Math.round(sample.scan),kinds.join(","));
            if (deep) {
                assert.equal(delta.focusDeferred,true);
                assert.equal(full.focusDeferred,true);
                assert.equal(await page.locator("input:focus").count(),1);
            }
            assert.deepEqual(delta.result.viewports,full.result.viewports,label);
            assert.equal(delta.passed,full.passed);
            if (expected) assert(kinds.includes(expected),label+" missing "+expected);
            if (group==="global") assert.equal(delta.mode,"full");
            sample.equal = true;
            save();
        }
    }
    await session.dispose();
} finally {
    await browser.close();
    rmSync(workspace,{recursive:true,force:true});
}
