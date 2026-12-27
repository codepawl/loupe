import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runProbe, auditPage } from "../src/index.mjs";
import { launchBrowser, loadPlaywright } from "../src/browser.mjs";
import { inspectPageState } from "../src/inspect.mjs";
import { checkGradientIcons } from "../src/icon-pixels.mjs";
import { resolveCliOptions } from "../src/cli.mjs";
import { stateFixtures } from "../bench/state-fixtures.mjs";

const dir = mkdtempSync(join(tmpdir(), "loupe-v07-"));
let browser;
before(async () => { browser = await launchBrowser(loadPlaywright([process.cwd()])); });
after(async () => {
    await browser?.close();
    rmSync(dir, { recursive: true, force: true });
});
async function probe(body, options = {}) {
    const file = join(dir, "test.html");
    writeFileSync(file, '<!doctype html><title>Test</title><body>' + body);
    const result = await runProbe({ browser, file, viewports: ["desktop"], noScreenshots: true, ...options });
    const report = result.viewports[0];
    for (const state of report.statesWithNewIssues) assert.equal(state.clickError, undefined);
    return report;
}

test("drawer opened by plain button reports new findings and warnings with portable evidence", async () => {
    const report = await probe(`
      <button onclick="document.querySelector('aside').hidden=false">Open settings</button>
      <aside hidden style="position:fixed;right:0;top:0;width:320px;height:500px;background:white">
        <button aria-label="Private label" style="background:white;display:grid;place-items:center;padding:0;width:44px;height:44px">
          <svg aria-hidden="true" width="24" height="24" style="transform:translateX(8px)"><rect width="24" height="24" fill="white"/></svg>
        </button>
      </aside>
      <script>onkeydown=event=>{if(event.key==='Escape')document.querySelector('aside').hidden=true}</script>`, { deep: true });
    const issue = report.statesWithNewIssues.flatMap(state => state.findings).find(item => item.kind === "invisible-icon");
    assert.equal(issue.evidence.state, "opened");
    assert.equal(issue.evidence.value, 1);
    assert.equal(issue.evidence.schemaVersion, 1);
    assert.ok(!JSON.stringify(issue.evidence).includes("Private label"));
    assert.equal(report.base.warnings.filter(w => w.kind === "icon-off-center").length, 1);
});

test("a dismissed modal must release the original document scroll lock", async () => {
    for (const restore of [false, true]) {
        const report = await probe(`
          <button aria-haspopup="dialog" onclick="document.body.style.overflow='hidden';document.querySelector('dialog').showModal()">Settings</button>
          <div style="height:200vh"></div>
          <dialog onclose="document.body.style.overflow='${restore ? "auto" : "hidden"}'"><button>Close</button></dialog>`);
        assert.equal(report.statesWithNewIssues.some(state => state.findings.some(item => item.kind === "stuck-scroll-lock")), !restore);
    }
});

test("scroll checks restore a nonzero position and respect inline suppression", async () => {
    const page = await browser.newPage();
    try {
        const html = stateFixtures(true).find(item => item.name === "bad-bottom-bar-permanent-occlusion-desktop").html;
        await page.setContent(html);
        await page.evaluate(() => scrollTo(0, 55));
        const result = await inspectPageState(page, { scroll: true });
        assert.ok(result.findings.some(item => item.kind === "bottom-bar-permanent-occlusion"));
        assert.equal(await page.evaluate(() => scrollY), 55);
        await page.locator("button").evaluate(element => element.dataset.loupeIgnore = "bottom-bar-permanent-occlusion");
        assert.ok(!(await inspectPageState(page, { scroll: true })).findings.some(item => item.kind === "bottom-bar-permanent-occlusion"));
    } finally {
        await page.close();
    }
});

test("input probe catches post-edit overlap without sending a request or typing into forms", async () => {
    let requests = 0;
    const server = createServer((request, response) => {
        if (request.url.startsWith("/write")) requests++;
        response.setHeader("content-type", "text/html");
        response.end(`<!doctype html><title>Search</title><input aria-label="Search" style="width:170px;height:40px">
          <div role="alert" hidden style="position:relative;top:-17px">Invalid</div>
          <form><input oninput="document.body.replaceChildren()"></form>
          <script>oninput=()=>{document.querySelector('[role=alert]').hidden=false;fetch('/write',{method:'POST'});fetch('/write?get')}</script>`);
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    try {
        for (const probeInputs of [false, true]) {
            const result = await runProbe({ browser, url: "http://127.0.0.1:" + server.address().port,
                probeInputs, crawl: false, noScreenshots: true, viewports: ["desktop"] });
            assert.equal(result.viewports[0].base.findings.some(item => item.kind === "validation-overlap"), probeInputs);
        }
        assert.equal(requests, 0);
    } finally {
        server.close();
    }
});

test("deep gradient checks cap work, restore styles and ignore high contrast", async () => {
    const page = await browser.newPage();
    try {
        const button = '<button style="background:linear-gradient(white,#eee)"><svg width="24" height="24"><rect width="24" height="24" fill="white"/></svg></button>';
        await page.setContent(button.repeat(5));
        const original = await page.content();
        const results = await checkGradientIcons(page);
        assert.equal(results.length, 3);
        assert.equal(await page.content(), original);
        await page.setContent(button.replace('fill="white"', 'fill="black"'));
        assert.deepEqual(await checkGradientIcons(page), []);
    } finally {
        await page.close();
    }
});

test("live probes are opt-in through CLI and config", () => {
    const defaults = resolveCliOptions(["index.html"], dir);
    assert.equal(defaults.probeInputs, false);
    assert.equal(defaults.deep, false);
    const options = resolveCliOptions(["--probe-inputs", "--deep", "index.html"], dir);
    assert.ok(options.deep && options.probeInputs);
    writeFileSync(join(dir, ".louperc.json"), '{"deep":true,"probeInputs":false}');
    const merged = resolveCliOptions(["index.html"], dir);
    assert.equal(merged.deep, true);
    assert.equal(merged.probeInputs, false);
});

test("horizontal table wrappers do not turn scrolled cell text into cramped outer padding", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 720 } });
    try {
        await page.setContent(`<div style="width:300px;overflow-x:auto;border:1px solid black">
          <table style="width:600px"><tr><td style="padding:12px">Normal table content in a scrollport</td></tr></table>
          </div>`);
        for (const offset of [0, 9, 44]) {
            await page.locator("div").evaluate((node, value) => node.scrollLeft = value, offset);
            const result = await auditPage(page);
            assert.ok(!result.findings.some(item => item.kind === "cramped-spacing"));
        }
    } finally {
        await page.close();
    }
});

test("intentional gradients, disabled icons and masonry cards stay clean", async () => {
    const page = await browser.newPage();
    try {
        await page.setContent(`<button disabled style="background:white"><svg width="20" height="20"><rect width="20" height="20" fill="white"/></svg></button>
          <button style="background:linear-gradient(red,blue)"><svg width="20" height="20"><circle r="6" cx="10" cy="10" fill="white"/></svg></button>
          <div data-masonry style="display:flex"><article style="width:200px;height:110px;background:white"></article>
          <article style="width:200px;height:200px;background:white"></article></div>`);
        const result = await auditPage(page);
        assert.ok(![...result.warnings,...result.findings].some(item => ["invisible-icon","uneven-card-row"].includes(item.kind)));
    } finally {
        await page.close();
    }
});
