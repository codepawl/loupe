import { gzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { CLEAN_FIXTURES } from "./fixtures.mjs";
import { VIEWPORT_PRESETS } from "../src/constants.mjs";
import { launchBrowser, loadPlaywright } from "../src/browser.mjs";
import { readScene } from "../src/rules/scene.mjs";

const browser = await launchBrowser(loadPlaywright([process.cwd()]));
const clean = [];
try {
    const page = await browser.newPage({ serviceWorkers: "block", javaScriptEnabled: false });
    await page.route("**/*", route => route.abort());
    for (const fixture of CLEAN_FIXTURES) {
        const facts = [];
        for (const view of fixture.viewports) {
            const {width,height} = VIEWPORT_PRESETS[view] || view;
            await page.setViewportSize({width,height});
            await page.setContent(fixture.html);
            const scene = await page.evaluate(readScene);
            if (!scene.complete) throw Error(fixture.name + " exceeded scene budget");
            facts.push(...scene.facts);
        }
        clean.push(facts);
    }
    // Positive applicability controls for templates absent from older fixtures.
    for (const html of [
        ...[0,1,2,3].map(px => '<dialog open style="padding:0;width:200px;overflow:hidden"><button style="display:block;width:80px;margin-left:' + (120+px) + 'px">Submit</button></dialog>'),
        ...[4,5,6,7].map(lines => '<div style="display:flex;font:16px/20px Arial"><p style="width:90px">' + "Descriptive ".repeat(lines) + '</p><button>OK</button></div>'),
        ...["#767676","#555","oklab(30% 0 0)","color(srgb .2 .2 .2)"].map(ink => '<input placeholder="Filter" style="background:white"><style>input::placeholder{opacity:1;color:' + ink + '}</style>'),
        '<dialog open style="width:220px;overflow:hidden"><button>OK</button></dialog>',
        '<dialog open style="width:150px;overflow:hidden"><div style="overflow:auto"><button style="width:220px">Scroll</button></div></dialog>',
        '<div style="display:flex;line-height:20px"><p>Long descriptive copy with room for useful line breaks beside a button.</p><button>OK</button></div>',
        '<input placeholder="Search" style="background:white"><style>input::placeholder{color:black}</style>',
    ]) {
        await page.setViewportSize({ width:390, height:844 });
        await page.setContent(html);
        clean.push((await page.evaluate(readScene)).facts);
    }
} finally {
    await browser.close();
}
console.log(clean.length, clean.flat().length, clean.flat().map(fact=>fact.value));
writeFileSync(new URL("../src/rules/clean.json.gz", import.meta.url), gzipSync(JSON.stringify(clean)));
