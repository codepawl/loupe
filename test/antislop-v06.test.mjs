import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { VIEWPORT_PRESETS, auditPage, createIncrementalAudit, buildVlmHandoff, formatAgentSummary, formatSummary, runProbe } from "../src/index.mjs";
import { launchBrowser, loadPlaywright } from "../src/browser.mjs";
import { previewRepairs } from "../src/index.mjs";

test("navigation connectors must cross visible SVG ink, including during an editor scan", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage();
        await page.setContent(`<!doctype html><style>
            body{margin:0;overflow:hidden}aside{position:absolute;top:20px;left:40px;width:230px;height:170px}
            .glyph{position:absolute;left:20px;top:20px;width:24px;height:24px}
            #rail{position:absolute;inset:0;pointer-events:none}
            </style><input aria-label="Search"><aside>
            <div><span><svg class="glyph" aria-hidden="true" viewBox="0 0 24 24">
            <path stroke="black" fill="none" stroke-width="2" d="M3 8L12 12L21 8M3 14L12 18L21 14"/>
            </svg></span>Transactions</div>
            <svg width="230" height="170" id="rail">
            <path d="M32 30v42q0 6 6 6" fill="none" stroke="gray"/></svg></aside>`);
        const options = {noReceipt:true};
        const hits = report=>report.findings.filter(item=>item.kind==="connector-icon-overlap");
        await page.focus("input");
        const session = createIncrementalAudit(page,"input",options);
        const original = await session.scan();
        assert.equal(hits(original).length,1);
        assert.equal(hits(original)[0].connector,"#rail > path");
        const preview = await previewRepairs(page);
        assert.ok(preview.verified);
        assert.equal(hits(preview.after).length,0);
        assert.equal(hits(await session.scan()).length,0);
        assert.equal(await page.locator("#rail path").evaluate(node=>node.getBoundingClientRect().top),70);
        await preview.undo();
        assert.equal(hits(await session.scan()).length,1);
        await session.dispose();
        const path = page.locator("#rail path");
        for (const [attribute,value] of [
            ["d","M32 51v21q0 6 6 6"],["d","M32 41v31"],["stroke","none"],
            ["stroke-opacity","0"],["stroke-dasharray","0 80"],["data-loupe-ignore","connector-icon-overlap"],
        ]) {
            const previous = await path.getAttribute(attribute);
            await path.evaluate((node,[key,next])=>node.setAttribute(key,next),[attribute,value]);
            assert.equal(hits(await auditPage(page,options)).length,0,attribute+"="+value);
            await path.evaluate((node,[key,old])=>old===null ? node.removeAttribute(key) : node.setAttribute(key,old),[attribute,previous]);
        }
        await page.locator("aside").evaluate(node=>node.style.transform="scale(1.2)");
        assert.equal(hits(await auditPage(page,options)).length,1);
        const cover = await page.addStyleTag({content:".glyph{z-index:2;background:white}"});
        assert.equal(hits(await auditPage(page,options)).length,0);
        await cover.evaluate(node=>node.remove());
        await page.locator(".glyph").evaluate(node=>node.style.opacity="0");
        assert.equal(hits(await auditPage(page,options)).length,0);
    } finally {
        await browser.close();
    }
});

test("repair preview rechecks peer sizes and restores inline styles", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage();
        await page.setContent(`<!doctype html><style>
            article{height:80px;width:320px;border:1px solid;border-radius:12px}
            section,footer{display:flex;gap:20px}footer{padding-top:70px;font:16px/20px Arial}
            li{padding:14px;border-radius:8px;background:#eee;font-size:17px}
            </style><section><article>One</article><article><footer><span>Income</span><span>Saved</span></footer></article></section>
            <ul><li style="padding-left:32px;font-size:23px;border-radius:22px">Alpha</li>
            <li>Beta</li><li>Gamma</li><li>Delta</li></ul>`);
        const crowded = await page.content();
        const rejected = await previewRepairs(page);
        assert.equal(rejected.verified,false);
        assert.equal(await page.content(),crowded);
        await page.addStyleTag({content:"footer{padding-inline:14px}"});
        const original = await page.content();
        const trial = await previewRepairs(page);
        assert.ok(trial.verified,trial.before.summary+"\n"+trial.after.summary);
        assert.equal(trial.edits.length,5);
        for (const edit of trial.edits) assert.equal(await page.locator(edit.selector).count(),1);
        assert.ok(!trial.after.warnings.some(item=>["design-outlier","card-label-overflow"].includes(item.kind)));
        await trial.undo();
        await trial.undo();
        assert.equal(await page.content(),original);
    } finally {
        await browser.close();
    }
});

async function withHtml(html, callback) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-antislop-v06-"));
    const htmlPath = path.join(tempDir, "index.html");
    fs.writeFileSync(htmlPath, html, "utf8");
    try {
        await callback(htmlPath);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

test("contrast ignores fully clipped captions and checks them again when partly visible", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage();
        await page.setContent(`<!doctype html><style>
            body{padding:100px;color:rgb(145,145,145);background:white;font:16px/24px Arial}
            .window{position:relative;overflow:hidden;height:24px}
            .window span{position:absolute;transform:translateY(-110%)}
            .fold{clip-path:inset(50% 0)}
            </style><input aria-label="Filter">
            <div class="window"><span>Previous</span></div>
            <div class="fold"><span>Income</span></div>
            <div style="clip-path:inset(0 50%)"><span>Expenses</span></div>
            <div style="overflow:visible;height:10px"><span>Current</span></div>`);
        await page.focus("input");
        const session = createIncrementalAudit(page,"input");
        const labels = report=>report.warnings.filter(item=>item.kind==="contrast-check").map(item=>item.element);
        const initial = labels(await session.scan());
        assert.equal(initial.length,1);
        assert.match(initial[0],/Current/);
        await page.addStyleTag({content:".window span{transform:translateY(-40%)}.fold{clip-path:inset(20% 0)}"});
        const restored = labels(await session.scan());
        assert.deepEqual(restored,labels(await auditPage(page)));
        assert.equal(restored.length,3);
        assert.match(restored.join(" "),/Previous.*Income.*Current/);
        await session.dispose();
    } finally {
        await browser.close();
    }
});

test("inferDesign learns repeated item CSS, separates variants and verifies the repair", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage();
        await page.setContent(`<!doctype html><style>
          li{background:#eee;border-radius:8px;display:flex;gap:8px;padding:10px;font:16px/1.5 Arial}
          li[aria-current]{padding:30px;font-size:24px}
          </style><input aria-label="Filter"><ul>
          ${"<li><b>A</b><span>Row</span></li>".repeat(5)}
          <li aria-current="page">Selected</li><li hidden style="display:none">Hidden</li></ul>`);
        await page.focus("input");
        const options = {inferDesign:true,noReceipt:true};
        const issues = report=>report.warnings.filter(w=>w.kind==="design-outlier");
        const session = createIncrementalAudit(page,"input",options);
        const seed = await session.scan();
        assert.deepEqual(issues(seed),[]);
        assert.ok(seed.designProfiles.some(profile=>profile.property==="column-gap" && profile.count===5 && profile.expected===8));
        const rule = await page.addStyleTag({content:
            "li:first-child{gap:20px;border-radius:20px}li:first-child span{font-size:22px}"});
        const changed = await session.scan();
        assert.deepEqual(issues(changed),issues(await auditPage(page,options)));
        assert.deepEqual(issues(changed).map(w=>w.design.property).sort(),["border-radius","column-gap","font-size"]);
        for (const warning of issues(changed)) {
            assert.equal(warning.design.count,4);
            assert.equal(await page.locator(warning.selector).count(),1);
        }
        assert.deepEqual(issues(await auditPage(page)),[]);
        await rule.evaluate(node=>node.remove());
        assert.deepEqual(issues(await session.scan()),[]);
        await session.dispose();
        await page.addStyleTag({content:"li:nth-child(-n+2){padding-left:25px}"});
        assert.deepEqual(issues(await auditPage(page,options)),[]);
    } finally {
        await browser.close();
    }
});

test("dashboard labels crossing a border and opt-in design values survive a CSS edit", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage();
        await page.setContent(`<!doctype html><style>
            article{width:320px;height:80px;border:1px solid;border-radius:12px}
            footer{display:flex;gap:26px;padding-top:70px;font:16px/20px Arial}
            </style><input aria-label="Filter"><article><footer><span>Income</span><span>Saved</span></footer></article>`);
        await page.focus("input");
        const options = {designChecks:[{selector:"footer",property:"column-gap",px:12}]};
        const session = createIncrementalAudit(page,"input",options);
        const relevant = report=>report.warnings.map(item=>item.kind).filter(kind=>["card-label-overflow","design-value"].includes(kind));
        assert.deepEqual(relevant(await auditPage(page)),["card-label-overflow"]);
        assert.deepEqual(relevant(await session.scan()),["card-label-overflow","design-value"]);
        await page.addStyleTag({content:"footer{gap:12px;padding-top:40px}"});
        assert.deepEqual(relevant(await session.scan()),[]);
        await session.dispose();
        await page.addStyleTag({content:"footer{padding-top:70px}span+span{display:none}"});
        assert.deepEqual(relevant(await auditPage(page)),[]);
        await assert.rejects(auditPage(page,{designChecks:[{selector:".missing",property:"font-size",px:12}]}),/No match/);
    } finally {
        await browser.close();
    }
});

test("status-badge-noise flags routine row pill spam, respects exception-only lists, and honors data-loupe-ignore", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      ul { list-style: none; padding: 0; margin: 0; max-width: 560px; }
      li { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #e4e4e7; }
      .pill { padding: 2px 10px; border-radius: 999px; font-size: 12px; }
      .ok { background: #dcfce7; color: #166534; }
      .bad { background: #fee2e2; color: #991b1b; }
    </style></head>
    <body><ul>
      <li><span>Rotterdam to Oslo</span><span class="pill ok">Delivered</span></li>
      <li><span>Porto to Dublin</span><span class="pill ok">On time</span></li>
      <li><span>Hamburg to Gdansk</span><span class="pill ok">Active</span></li>
      <li><span>Antwerp to Bergen</span><span class="pill bad">Delayed</span></li>
    </ul></body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "status-badge-noise"), formatSummary(result));
    });

    const cleanHtml = brokenHtml
        .replace('<span class="pill ok">Delivered</span>', "<span>Delivered Dec 18</span>")
        .replace('<span class="pill ok">On time</span>', "<span>Arrives Dec 23</span>")
        .replace('<span class="pill ok">Active</span>', "<span>Arrives Dec 24</span>");

    await withHtml(cleanHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.warnings.some((item) => item.kind === "status-badge-noise"), false, formatSummary(result));
    });

    const ignoredHtml = brokenHtml.replace("<body><ul>", '<body><ul data-loupe-ignore="status-badge-noise">');
    await withHtml(ignoredHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.warnings.some((item) => item.kind === "status-badge-noise"), false, formatSummary(result));
    });
});

test("decorative-left-border flags rainbow/repeated card accents, exempts blockquotes/nav, and honors data-loupe-ignore", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      .list { max-width: 520px; display: grid; gap: 10px; }
      .card { padding: 14px 16px; background: #f4f4f5; border-radius: 8px; }
      .blue { border-left: 4px solid #2563eb; }
      .orange { border-left: 4px solid #ea580c; }
    </style></head>
    <body><div class="list">
      <div class="card blue">Order one</div>
      <div class="card orange">Order two</div>
    </div></body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "decorative-left-border"), formatSummary(result));
    });

    const ignoredHtml = brokenHtml.replace('<div class="list">', '<div class="list" data-loupe-ignore="decorative-left-border">');
    await withHtml(ignoredHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.warnings.some((item) => item.kind === "decorative-left-border"), false, formatSummary(result));
    });
});

test("nested-modal catches static stacks, dynamic crawl-triggered stacks, ignores double-wrappers, and honors data-loupe-ignore", async () => {
    const dynamicHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: system-ui, sans-serif; background: #f4f4f5; }
      .modal-a { position: fixed; top: 80px; left: 200px; width: 480px; height: 320px; padding: 20px; background: #fff; border: 1px solid #d4d4d8; border-radius: 12px; z-index: 10; }
      .modal-b { position: fixed; top: 140px; left: 320px; width: 320px; height: 220px; padding: 20px; background: #fff; border: 1px solid #a1a1aa; border-radius: 12px; z-index: 20; }
      .modal-b[hidden] { display: none; }
    </style></head>
    <body>
      <div role="dialog" aria-modal="true" aria-label="New event" class="modal-a">
        <h2>New event</h2>
        <button type="button" id="open-nested" aria-haspopup="dialog" aria-expanded="false">Add guests</button>
      </div>
      <div role="dialog" aria-modal="true" aria-label="Add guests" class="modal-b" hidden>
        <h2>Add guests</h2>
        <button type="button" id="close-nested">Close</button>
      </div>
      <script>
        const trigger = document.getElementById("open-nested");
        const second = document.getElementById("close-nested").parentElement;
        trigger.addEventListener("click", () => { second.hidden = false; trigger.setAttribute("aria-expanded", "true"); });
        document.getElementById("close-nested").addEventListener("click", () => { second.hidden = true; trigger.setAttribute("aria-expanded", "false"); });
        document.addEventListener("keydown", (event) => { if (event.key === "Escape") { second.hidden = true; trigger.setAttribute("aria-expanded", "false"); } });
      </script>
    </body></html>`;

    await withHtml(dynamicHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: true, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "nested-modal"), formatSummary(result));
    });

    const ignoredStaticHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      .modal-a { position: fixed; top: 80px; left: 200px; width: 480px; height: 320px; background: #fff; }
      .modal-b { position: fixed; top: 140px; left: 320px; width: 320px; height: 220px; background: #fff; }
    </style></head>
    <body>
      <div role="dialog" aria-modal="true" class="modal-a">A</div>
      <div role="dialog" aria-modal="true" class="modal-b" data-loupe-ignore="nested-modal">B</div>
    </body></html>`;

    await withHtml(ignoredStaticHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.warnings.some((item) => item.kind === "nested-modal"), false, formatSummary(result));
    });
});

test("narrow-row-hit-target flags inert rows with trailing View links, passes stretched links and actions, and honors data-loupe-ignore", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      ul { list-style: none; padding: 0; margin: 0; max-width: 560px; }
      li { display: flex; justify-content: space-between; align-items: center; height: 52px; padding: 0 16px; border-bottom: 1px solid #e4e4e7; }
    </style></head>
    <body><ul>
      <li><span>Amara Osei</span><a href="/patients/1">View</a></li>
      <li><span>Felix Brandt</span><a href="/patients/2">View</a></li>
      <li><span>Rosa Delgado</span><a href="/patients/3">View</a></li>
    </ul></body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "narrow-row-hit-target"), formatSummary(result));
    });

    const ignoredHtml = brokenHtml.replace("<body><ul>", '<body><ul data-loupe-ignore="narrow-row-hit-target">');
    await withHtml(ignoredHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.warnings.some((item) => item.kind === "narrow-row-hit-target"), false, formatSummary(result));
    });
});

test("load timeline catches premature-empty-state-flash and skeleton-thrash, and honors data-loupe-ignore", async () => {
    const thrashHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .tile { height: 70px; background: #e4e4e7; }
      .bar { height: 28px; margin-bottom: 8px; background: #e4e4e7; }
    </style></head>
    <body>
      <main id="inbox"><div class="grid"><div class="tile" data-skeleton></div><div class="tile" data-skeleton></div></div></main>
      <script>
        const inbox = document.getElementById("inbox");
        setTimeout(() => { inbox.innerHTML = "<p>No messages yet</p>"; }, 140);
        setTimeout(() => { inbox.innerHTML = '<div class="bar" data-skeleton></div><div class="bar" data-skeleton></div>'; }, 280);
        setTimeout(() => { inbox.innerHTML = "<ul><li>Hana: Moving Thursday to 4 PM</li><li>Owen: Finished chapter 6</li><li>Priya: Diagram helped</li></ul>"; }, 440);
      </script>
    </body></html>`;

    await withHtml(thrashHtml, async (filePath) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            waitMilliseconds: 650,
            noScreenshots: true,
        });
        const warningKinds = new Set(result.viewports[0].base.warnings.map((item) => item.kind));
        assert.ok(warningKinds.has("premature-empty-state-flash"), formatSummary(result));
        assert.ok(warningKinds.has("skeleton-thrash"), formatSummary(result));
    });

    const ignoredHtml = thrashHtml.replace(
        '<main id="inbox">',
        '<main id="inbox" data-loupe-ignore="premature-empty-state-flash,skeleton-thrash">'
    );
    await withHtml(ignoredHtml, async (filePath) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            waitMilliseconds: 650,
            noScreenshots: true,
        });
        const warningKinds = new Set(result.viewports[0].base.warnings.map((item) => item.kind));
        assert.equal(warningKinds.has("premature-empty-state-flash"), false, formatSummary(result));
        assert.equal(warningKinds.has("skeleton-thrash"), false, formatSummary(result));
    });
});

test("unsized-media flags <video> without dimensions/aspect-ratio and passes aspect-ratio video", async () => {
    const unsizedVideoHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; padding: 24px; } video { width: 320px; height: 180px; display: block; background: #111; }</style></head>
    <body><video muted></video></body></html>`;

    await withHtml(unsizedVideoHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "unsized-media"), formatSummary(result));
    });

    const sizedVideoHtml = unsizedVideoHtml.replace("background: #111;", "aspect-ratio: 16 / 9; background: #111;");
    await withHtml(sizedVideoHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.warnings.some((item) => item.kind === "unsized-media"), false, formatSummary(result));
    });
});

test("slop-copy catches UI self-narration and buildVlmHandoff includes the 3 anti-slop craft dimensions", async () => {
    const copyHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }</style></head>
    <body><h1>Export</h1><p>Choose the account you would like to export from. Clicking this button will start your export.</p></body></html>`;

    await withHtml(copyHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, slopCopy: true, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "slop-copy"), formatSummary(result));
    });

    const packet = buildVlmHandoff({ passed: true, url: "http://example.local", totalWarnings: 0, viewports: [] }, { mode: "both" });
    const dimensions = new Set(packet.rubric.map((item) => item.dimension));
    assert.ok(dimensions.has("copy-economy-and-plain-labels"));
    assert.ok(dimensions.has("subtraction-pass"));
    assert.ok(dimensions.has("decision-anchor-conventions"));
    const trustRule = packet.walkthrough.protocol.reportRubric.find((item) => item.dimension === "trust-transparency");
    assert.match(trustRule.prompt, /beside the commit CTA/i);
});

test("cramped-spacing bounds checks per visible edge while still catching cramped top-bordered sections", async () => {
    const cleanDividerHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px 40px; font-family: system-ui, sans-serif; background: #fff; color: #111114; }
      section { max-width: 960px; border-top: 1px solid #e4e4e7; padding-top: 32px; padding-inline: 0; }
      h2 { margin: 0 0 12px; font-size: 22px; }
      p { margin: 0; line-height: 1.6; max-width: 65ch; }
    </style></head>
    <body><main><section><h2>Method</h2><p>Open-sided divider sections have no left or right frame edges.</p></section></main></body></html>`;

    await withHtml(cleanDividerHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.findings.some((item) => item.kind === "cramped-spacing"), false, formatSummary(result));
    });

    const crampedTopHtml = cleanDividerHtml.replace("padding-top: 32px;", "padding-top: 2px;");
    await withHtml(crampedTopHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        const finding = result.viewports[0].base.findings.find((item) => item.kind === "cramped-spacing");
        assert.ok(finding, formatSummary(result));
        assert.doesNotMatch(finding.message, /Infinity/);
    });
});

test("large pages use Rust and retain the same findings when CSP blocks WebAssembly", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage();
        const rows = Array.from({ length: 790 }, (_, index) =>
            `<button id="item${index}">Item ${index}</button>`).join("");
        const markup = `<style>
            button {width:96px;height:40px}
            #second {margin-left:-20px}
            .small {width:16px;height:16px;padding:0}
            </style><button id="first">First</button><button id="second">Second</button>
            <div><button class="small">A</button><button class="small">B</button></div>${rows}`;
        const documents = [markup, `<meta http-equiv="Content-Security-Policy" content="script-src 'none'">${markup}`];
        const reports = [];
        for (const documentText of documents) {
            await page.goto("data:text/html," + encodeURIComponent("<!doctype html>" + documentText));
            await page.evaluate(() => {
                window.wasmInstances = 0;
                WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
                    construct(target, args) {
                        const instance = Reflect.construct(target, args);
                        if (instance.exports.sweep) window.wasmInstances++;
                        return instance;
                    },
                });
            });
            const audit = await auditPage(page);
            assert.ok(audit.findings.some(item => item.kind === "overlap"));
            assert.ok(audit.warnings.some(item => item.kind === "crowded-targets"));
            reports.push([audit.findings, audit.warnings]);
            await page.addStyleTag({content: "#second {margin-left:0} .small {width:40px;height:40px}"});
            const fixed = await auditPage(page);
            assert.ok(!fixed.findings.some(item => item.kind === "overlap"));
            assert.ok(!fixed.warnings.some(item => item.kind === "crowded-targets"));
            assert.equal(await page.evaluate(() => window.wasmInstances), reports.length === 1 ? 1 : 0);
        }
        assert.deepEqual(reports[0], reports[1]);
    } finally {
        await browser.close();
    }
});

test("full audits scope focus to open modals and recheck background controls on close", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width">
            <style>
              #behind {position:fixed;bottom:10px;left:20px;width:80px;height:40px}
              nav {position:fixed;inset:auto 0 0;height:60px;background:white}
              [role=dialog] {position:fixed;top:100px;left:50px;background:white;padding:20px}
              #inside {outline:none;box-shadow:none;width:90px;height:30px}
              #close {margin-left:36px}
            </style>
            <button id="behind">Accept</button><nav>Home</nav>
            <div role="dialog" aria-modal="true"><button id="inside">Details</button><button id="close">Close</button></div>`);
        const open = await auditPage(page);
        assert.ok(!open.findings.some(item => item.kind === "focus-obscured"));
        assert.ok(open.warnings.some(item => item.kind === "focus-visible" && item.selector === "#inside"));
        assert.ok(!open.warnings.some(item => item.kind === "tiny-target" && item.selector === "#close"));
        await page.addStyleTag({ content: "#close {height:21px}" });
        const resized = await auditPage(page);
        assert.ok(resized.warnings.some(item => item.kind === "tiny-target" && item.selector === "#close"));
        await page.evaluate(() => document.querySelector("[role=dialog]").remove());
        const closed = await auditPage(page);
        assert.ok(closed.findings.some(item => item.kind === "focus-obscured" && item.selector === "#behind"));
    } finally {
        await browser.close();
    }
});

test("CSS attribution follows replaced styles and navigation in a reused tab", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage();
        for (const offset of [20, 26, 31]) {
            const html = `<!doctype html><style>button{width:90px;height:42px} #a{margin-right:-${offset}px}</style>
                <button id="a">Accept</button><button id="b">Decline</button>`;
            if (offset === 20) await page.setContent(html);
            if (offset === 26) await page.evaluate(() => {
                document.querySelector("style").textContent = "button{width:90px;height:42px} #a{margin-right:-26px}";
            });
            if (offset === 31) await page.goto("data:text/html," + encodeURIComponent(html));
            const audit = await auditPage(page);
            const issue = audit.findings.find(item => item.kind === "overlap");
            assert.ok(issue?.cssRule?.includes("-" + offset + "px"), JSON.stringify(issue));
        }
    } finally {
        await browser.close();
    }
});

test("the first audit after navigation still uses the large-page inspector and reads fresh text", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.setContent("<!doctype html><p>Previous page</p>");
        await auditPage(page);
        const markup = '<!doctype html><style>button{width:72px;height:36px} #text{color:#eee}</style>' +
            '<p id="text">Check this contrast</p>' + '<button>Open</button>'.repeat(800);
        await page.goto("data:text/html," + encodeURIComponent(markup));
        await page.evaluate(() => {
            window.sweeps = 0;
            WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
                construct(target, args) {
                    const instance = Reflect.construct(target, args);
                    if (instance.exports.sweep) window.sweeps++;
                    return instance;
                },
            });
        });
        const first = await auditPage(page);
        assert.equal(await page.evaluate(() => window.sweeps), 1);
        const lowContrast = item => item.kind === "contrast-check" && item.selector === "#text";
        assert.ok([...first.findings, ...first.warnings].some(lowContrast));
        await page.evaluate(() => {
            const text = document.querySelector("#text");
            text.textContent = "Updated";
            text.style.color = "black";
        });
        const next = await auditPage(page);
        assert.ok(![...next.findings, ...next.warnings].some(lowContrast));
        assert.equal(await page.evaluate(() => window.sweeps), 1);
    } finally {
        await browser.close();
    }
});

test("incremental scans keep independent edits, invalidate global changes and reset on navigation", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const session = createIncrementalAudit(page, "body > article");
    try {
        const rows = Array.from({ length: 40 }, (_, index) =>
            '<article><button id="btn' + index + '">Buy ' + index + '</button></article>').join("");
        await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width">
            <style>article{height:50px;display:flex;align-items:center}button{width:90px;height:36px}</style>${rows}`);
        const compare = async mode => {
            const actual = await session.scan();
            assert.equal(actual.mode, mode, actual.reason);
            const expected = await auditPage(page);
            assert.deepEqual(actual.result.viewports, expected.result.viewports);
            assert.equal(actual.passed, expected.passed);
            return actual;
        };
        await compare("full");
        await page.evaluate(() => document.querySelector("#btn22").style.height = "14px");
        const one = await compare("incremental");
        assert.ok(one.warnings.some(item => item.selector === "#btn22" && item.kind === "tiny-target"));
        await page.evaluate(() => document.querySelector("#btn13").style.height = "16px");
        const both = await compare("incremental");
        assert.equal(both.warnings.filter(item => item.kind === "tiny-target").length, 2);
        await page.evaluate(() => document.querySelector("#btn22").style.removeProperty("height"));
        const left = await compare("incremental");
        assert.equal(left.warnings.filter(item => item.kind === "tiny-target").length, 1);
        await page.evaluate(() => document.querySelector("#btn13").style.removeProperty("height"));
        await compare("incremental");
        await page.evaluate(() => document.styleSheets[0].cssRules[1].style.color = "#eee");
        await compare("full");
        await page.evaluate(() => document.body.insertAdjacentHTML("afterbegin", "<button></button>"));
        await compare("full");
        await page.goto("data:text/html,<!doctype html><p>Another document</p>");
        await compare("full");
        await session.dispose();
        await assert.rejects(session.scan(), /disposed/);
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("idle editor preparation revalidates late changes and never tags the live DOM", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"input");
    try {
        await page.setContent('<style>button{width:120px;height:40px}.small{height:14px}aside{color:#eee}</style>' +
            '<input aria-label="Search"><button>Search</button><main></main><aside><span>Account</span></aside>' +
            '<span hidden></span>'.repeat(160));
        await page.locator("input").focus();
        await session.scan();
        await page.evaluate(()=>{
            window.idles = 0;
            window.requestIdleCallback = callback => setTimeout(()=>{
                callback(deadline);
                window.idles++;
            },0);
            window.cancelIdleCallback = clearTimeout;
            if (window.scheduler?.postTask) {
                const post = scheduler.postTask.bind(scheduler);
                scheduler.postTask = (callback,options)=>post(()=>{
                    callback();
                    window.idles++;
                },options);
            }
            const deadline = {timeRemaining:()=>8};
            window.tags = 0;
            new MutationObserver(records=>window.tags+=records.length).observe(document,{
                attributes:true,subtree:true,attributeFilter:["data-loupe-pixel-id"],
            });
            document.querySelector("button").className = "small";
        });
        await page.waitForFunction(()=>window.idles >= 5);
        const compare = async () => {
            const result = await session.scan();
            assert.deepEqual(result.result.viewports,(await auditPage(page)).result.viewports);
            return result;
        };
        const small = await compare();
        assert.equal(small.path,"prepared");
        assert.ok(small.preparationMs > 0);
        assert.ok(small.warnings.some(item=>item.kind==="tiny-target"));
        assert.ok(small.findings.some(item=>item.kind==="contrast-check" && !item.cssRule));
        await page.evaluate(()=>{
            window.idles = 0;
            document.styleSheets[0].insertRule("aside span{color:#ddd}",3);
            document.querySelector("aside").classList.add("modified");
        });
        await page.waitForFunction(()=>window.idles >= 5);
        const authored = await compare();
        assert.equal(authored.path,"prepared");
        assert.ok(authored.findings.some(item=>item.kind==="contrast-check" && item.cssRule?.includes("aside span")));
        await page.evaluate(()=>{
            window.idles = 0;
            document.querySelector("main").innerHTML = '<button></button>';
        });
        await page.waitForFunction(()=>window.idles >= 5);
        await page.evaluate(()=>{
            document.styleSheets[0].cssRules[1].style.height = "40px";
            document.querySelector("main button").textContent = "Apply";
        });
        const fixed = await compare();
        assert.ok(!fixed.warnings.some(item=>item.kind==="tiny-target"));
        assert.ok(!fixed.findings.some(item=>item.kind==="unlabeled-control"));
        assert.equal(await page.evaluate(()=>window.tags),0);
        await page.evaluate(()=>{
            window.idles = 0;
            const box = document.querySelector("button").getBoundingClientRect();
            const glass = document.createElement("div");
            glass.id = "glass";
            Object.assign(glass.style,{position:"fixed",opacity:"0",background:"red",zIndex:"5",
                left:box.left+"px",top:box.top+"px",width:box.width+"px",height:box.height+"px"});
            document.body.append(glass);
        });
        await page.waitForFunction(()=>window.idles>=2);
        const blocked = await compare();
        assert.ok(blocked.findings.some(item=>item.kind==="click-intercepted" && item.hitTest?.restored===0));
        assert.equal(await page.evaluate(()=>document.adoptedStyleSheets.length),0);
        await page.locator("#glass").evaluate(node=>node.remove());
        await page.evaluate(()=>document.querySelector("main").remove());
        await session.dispose();
        const count = await page.evaluate(()=>window.idles);
        await page.waitForTimeout(350);
        assert.equal(await page.evaluate(()=>window.idles),count);
        const manual = createIncrementalAudit(page,"input",{prepareOnIdle:false});
        try {
            await manual.scan();
            await page.evaluate(()=>document.querySelector("button").classList.remove("small"));
            await page.waitForTimeout(350);
            const fresh = await manual.scan();
            assert.equal(fresh.preparationMs,0);
            assert.equal(await page.evaluate(()=>window.idles),count);
            assert.deepEqual(fresh.result.viewports,(await auditPage(page)).result.viewports);
        } finally {
            await manual.dispose();
        }
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("editor invalidates layout for media changes and drawing without DOM mutations", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage({colorScheme:"light"});
    const options = {checkFocus:false};
    const session = createIncrementalAudit(page,"input",options);
    const compare = async () => {
        const report = await session.scan();
        assert.deepEqual(report.result.viewports,(await auditPage(page,options)).result.viewports);
        return report;
    };
    try {
        await page.setContent('<style>button{width:90px;height:42px}@media(prefers-color-scheme:dark){button{height:12px}}</style>' +
            '<input aria-label="Draft"><button>Save</button><div popover="manual"><button></button></div>');
        await page.locator("input").focus();
        await compare();
        await page.locator("input").fill("edited");
        assert.equal((await compare()).path,"fields");
        await page.emulateMedia({colorScheme:"dark"});
        assert.ok((await compare()).warnings.some(item=>item.kind==="tiny-target"));
        await page.evaluate(()=>document.querySelector("[popover]").showPopover());
        assert.ok((await compare()).findings.some(item=>item.kind==="unlabeled-control"));
        await page.evaluate(()=>document.querySelector("[popover]").hidePopover());
        assert.ok(!(await compare()).findings.some(item=>item.kind==="unlabeled-control"));
        await page.evaluate(()=>document.body.append(document.createElement("canvas")));
        assert.ok((await compare()).warnings.some(item=>item.kind==="blank-canvas"));
        await page.evaluate(()=>document.querySelector("canvas").getContext("2d").fillRect(0,0,300,150));
        assert.ok(!(await compare()).warnings.some(item=>item.kind==="blank-canvas"));
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("app rows recheck keyboard focus after a class hides the outline", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"article");
    try {
        await page.setContent('<style>article{height:50px}button{height:36px;width:90px}.lost{outline:none}</style>' +
            '<article><button>Save</button></article>'.repeat(20));
        await session.scan();
        for (const lost of [true,true,false]) {
            await page.evaluate(value=>document.querySelector("button").classList.toggle("lost",value),lost);
            const report = await session.scan();
            assert.equal(report.mode,"incremental",report.reason);
            assert.deepEqual(report.result.viewports,(await auditPage(page)).result.viewports);
            assert.equal(report.warnings.some(item=>item.kind==="focus-visible"),lost);
        }
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("editor attribution follows replacement rules even when the controls do not move", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"input");
    try {
        await page.setContent('<style>button{width:90px;height:42px} #a{margin-right:-20px}</style>' +
            '<button id="a">Settings</button><button>Help</button><div><input aria-label="Draft"></div>');
        await page.locator("input").focus();
        for (const selector of ["#a","button#a"]) {
            await page.evaluate(value=>{
                document.querySelector("style").textContent = "button{width:90px;height:42px} "+value+"{margin-right:-20px}";
            },selector);
            for (const text of ["Draft","Edited"]) {
                await page.locator("input").fill(text);
                const report = await session.scan();
                assert.deepEqual(report.result.viewports,(await auditPage(page)).result.viewports);
                assert.ok(report.findings.find(item=>item.kind==="overlap")?.cssRule?.includes(selector));
                if (text==="Edited") assert.equal(report.path,"fields");
            }
        }
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("nested drafts remeasure text, retain selection and invalidate layout and pixel evidence", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"main input");
    try {
        await page.setContent(`<style>
            p {background:linear-gradient(white,white);color:#222}
            input {width:100px;height:36px;font-size:16px}
        </style><main><article><section><div><p>Account details</p>
        <input placeholder="Enter a very long account name" value="Draft" onblur="this.remove()">
        </div></section></article></main>`);
        const input = page.locator("input");
        await input.focus();
        const compare = async () => {
            const before = await input.evaluate(n=>[n.value,n.selectionStart,n.selectionEnd,n.selectionDirection]);
            const actual = await session.scan();
            assert.equal(actual.focusDeferred,true);
            assert.deepEqual(await page.locator("input:focus").evaluate(n=>
                [n.value,n.selectionStart,n.selectionEnd,n.selectionDirection]),before);
            const full = await auditPage(page);
            assert.deepEqual(actual.result.viewports,full.result.viewports);
            assert.equal(actual.passed,full.passed);
            return actual;
        };
        assert.equal((await compare()).mode,"full");
        await input.evaluate(n=>n.setSelectionRange(1,4,"backward"));
        assert.equal((await compare()).path,"fields");
        await input.fill("");
        assert.ok((await compare()).warnings.some(x=>x.kind==="placeholder-clipped"));
        await input.fill("Revised");
        assert.ok(!(await compare()).warnings.some(x=>x.kind==="placeholder-clipped"));
        await page.evaluate(()=>document.styleSheets[0].cssRules[0].style.background="linear-gradient(#333,#333)");
        const dark = await compare();
        assert.equal(dark.mode,"full");
        assert.ok([...dark.findings,...dark.warnings].some(x=>x.kind==="pixel-contrast"));
        await page.evaluate(()=>document.querySelector("main").insertAdjacentHTML("beforeend","<button></button>"));
        assert.notEqual((await compare()).path,"fields");
        await input.evaluate(n=>n.type="email");
        await compare();
        await page.goto("data:text/html,<main>New page</main>");
        assert.equal((await session.scan()).mode,"full");
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("nested rows detect silent value changes outside the current working set", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"ul > li");
    try {
        await page.setContent(`<style>li{height:60px}input{width:140px;height:38px;font:16px Arial}</style>
            <main><article><section><div><ul>${Array.from({length:30},(_,i)=>
                `<li id="row${i}"><input aria-label="Description ${i}" value="Draft"
                    placeholder="Write a long description here for this row"></li>`).join("")}</ul></div></section></article></main>`);
        await session.scan();
        for (const text of ["","Revised"]) {
            await page.locator("#row5 input").evaluate((node,value)=>{ node.value = value; },text);
            const delta = await session.scan();
            const full = await auditPage(page);
            assert.equal(delta.mode,"incremental",delta.reason);
            assert.equal(delta.warnings.some(item=>item.kind==="placeholder-clipped"),!text);
            assert.deepEqual(delta.result.viewports,full.result.viewports);
        }
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("a full fallback preserves a focused editor that commits on blur", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"li");
    try {
        await page.setContent('<div><ul><li><input aria-label="Edit" value="Draft" onblur="this.remove()"></li></ul></div>');
        await page.locator("input").focus();
        const delta = await session.scan();
        assert.equal(delta.focusDeferred,true);
        assert.deepEqual(delta.result.viewports,(await auditPage(page)).result.viewports);
        assert.equal(await page.locator("input:focus").count(),1);
        await auditPage(page,{checkFocus:true});
        assert.equal(await page.locator("input").count(),0);
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("app rows retain full results across DOM edits, portals and animation frames", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"#app > article");
    const compare = async mode => {
        const actual = await session.scan();
        const expected = await auditPage(page);
        assert.equal(actual.mode,mode,actual.reason);
        assert.deepEqual(actual.result.viewports,expected.result.viewports);
        assert.equal(actual.passed,expected.passed);
        return actual;
    };
    try {
        await page.setContent('<style>article{display:flex;align-items:center;height:52px;gap:8px}button{height:36px;width:92px}' +
            '[role=dialog]{position:fixed;background:white;top:120px;left:120px;width:300px;padding:20px}</style>' +
            '<div id="app">' + '<article><span>Stock</span><button>Buy</button></article>'.repeat(30) + '</div>');
        await compare("full");
        await page.evaluate(()=>{
            const row = document.querySelectorAll("article")[5];
            row.firstElementChild.firstChild.data = "More stock";
            row.insertAdjacentHTML("beforeend","<span>New</span>");
        });
        await compare("incremental");
        await page.evaluate(()=>document.querySelector("#app").insertAdjacentHTML("beforeend",
            "<article><span>Tail</span><button>Edit</button></article>"));
        await compare("incremental");
        await page.evaluate(()=>document.querySelector("#app").lastElementChild.remove());
        await compare("incremental");
        await page.evaluate(()=>{
            const button = document.querySelectorAll("article button")[9];
            window.motion = button.animate([{height:"36px"},{height:"12px"}],{duration:800,fill:"both"});
            window.motion.pause();
            window.motion.currentTime = 800;
        });
        assert.ok((await compare("incremental")).warnings.some(item=>item.kind==="tiny-target"));
        await page.evaluate(()=>window.motion.cancel());
        assert.ok(!(await compare("incremental")).warnings.some(item=>item.kind==="tiny-target"));
        await page.evaluate(()=>document.body.insertAdjacentHTML("beforeend",
            '<div role="dialog" aria-modal="true"><button></button></div>'));
        assert.ok((await compare("incremental")).findings.some(item=>item.kind==="unlabeled-control"));
        await page.evaluate(()=>document.querySelector("[role=dialog]").remove());
        await compare("incremental");
        await page.evaluate(()=>document.querySelector("article").after(document.createElement("article")));
        await compare("full");
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("repeated full audits read fresh styles, dynamic focus targets and a new document", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage();
        await page.setContent(`<!doctype html><style>
            button { width: 80px; height: 36px; }
            button:focus { outline: 2px solid black; }
            button + button:focus { outline: none; box-shadow: none; }
            .cover { position: absolute; inset: 0; opacity: 0; background: black; }
        </style><button>Save</button><div class="cover"></div>
        <script>
            const save = document.querySelector("button");
            save.addEventListener("focus", () => save.after(save.cloneNode(true)), {once:true});
        </script>`);
        const first = await auditPage(page);
        assert.ok(first.findings.some(item => item.hitTest?.during === 5));
        assert.ok(first.warnings.some(item => item.kind === "focus-visible"));
        await page.addStyleTag({ content: ".cover { pointer-events:none } button + button:focus { outline: 2px solid blue }" });
        const second = await auditPage(page);
        assert.ok(!second.findings.some(item => item.kind === "click-intercepted"));
        assert.ok(!second.warnings.some(item => item.kind === "focus-visible"));
        await page.goto("data:text/html,<!doctype html><button></button>");
        for (let i = 0; i < 2; i++) {
            const report = await auditPage(page);
            assert.ok(report.findings.some(item => item.kind === "unlabeled-control"));
        }
    } finally {
        await browser.close();
    }
});

test("a nested scrollport must have enough travel to clear the fixed bottom navigation", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.setContent(`<!doctype html><style>
            body {margin:0} main {height:100vh;overflow:auto;box-sizing:border-box;padding-bottom:70px}
            button {width:100%;height:60px} nav {position:fixed;bottom:0;width:100%;background:white}
        </style><main><div style="height:790px"></div><button>Order</button></main><nav><button>Home</button></nav>`);
        const overlaps = async () => (await auditPage(page, { checkFocus:false })).findings
            .filter(item => ["overlap", "surface-overlap"].includes(item.kind));
        assert.equal((await overlaps()).length, 0);
        await page.evaluate(() => { document.querySelector("main").scrollTop = 3; });
        await auditPage(page);
        assert.equal(await page.locator("main").evaluate(node => node.scrollTop), 3);
        await page.evaluate(() => { document.querySelector("main").scrollTop = 0; });
        await page.addStyleTag({ content: "main {padding-bottom:0}" });
        assert.ok((await overlaps()).length > 0);
    } finally {
        await browser.close();
    }
});

test("mobile layout checks distinguish clipped, covered and unpainted content from intentional UI", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width">
            <style>
                section { position: relative; width: 300px; overflow: hidden; }
                .row { display: flex; }
                .row div { flex: 0 0 340px; }
                #scroll { overflow: auto; }
                #badge { position: absolute; right: -10px; top: 0; width: 180px; }
                p { margin: 0; }
                button { width: 22px; height: 22px; }
            </style>
            <button id="mini" aria-label="Menu">+</button>
            <section id="grid" class="row"><div>Wide column</div></section>
            <section id="scroll" class="row"><div>Scrollable column</div></section>
            <section id="clip"><table style="width:500px"><tr><td>Cells</td></tr></table></section>
            <canvas id="empty"></canvas><canvas id="painted"></canvas>
            <main style="margin-top:550px"><section id="feed"><p>Some longer text to overlap the label here</p>
                <div id="badge">Overlapping label</div></section></main>`);
        await page.evaluate(() => document.querySelector("#painted").getContext("2d").fillRect(0, 0, 200, 80));
        const audit = () => auditPage(page, { checkFocus: false });
        const report = await audit();
        const selectors = kind => report.warnings.filter(item => item.kind === kind).map(item => item.selector);
        assert.deepEqual(selectors("blank-canvas"), ["#empty"]);
        assert.deepEqual(selectors("clipped-content"), ["#grid", "#clip", "#feed"]);
        assert.deepEqual(selectors("tiny-target"), ["#mini"]);
        assert.equal(selectors("text-collision").length, 1);
        assert.doesNotMatch(report.agentSummary, /issue: undefined/);
        await page.addStyleTag({ content: "section {overflow:auto} #badge {position:static} button {width:32px;height:32px}" });
        await page.evaluate(() => document.querySelector("#empty").getContext("2d").fillRect(0, 0, 100, 40));
        const fixed = await audit();
        assert.ok(!fixed.warnings.some(item => ["tiny-target", "clipped-content", "blank-canvas", "text-collision"].includes(item.kind)));
    } finally {
        await browser.close();
    }
});

test("hidden icon text cannot name a button, but sibling text, aria labels and image alt can", async () => {
    const html = `<!doctype html><html lang="en"><head><title>Icon buttons</title></head><body>
        <button id="menu"><span aria-hidden="true"><b>⋮</b></span></button>
        <button id="close" aria-label="Close"><span aria-hidden="true">×</span></button>
        <button id="send"><span aria-hidden="true">+</span><span>Send</span></button>
        <button id="info"><img alt="About" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"></button>
        </body></html>`;
    await withHtml(html, async (file) => {
        const result = await runProbe({ file, viewports: [VIEWPORT_PRESETS.mobile], crawl: false, noScreenshots: true });
        const issues = result.viewports[0].base.findings.filter(item => item.kind === "unlabeled-control");
        assert.deepEqual(issues.map(item => item.selector), ["#menu"]);
    });
});

test("a verified blank edge uses one fresh strip and rejects changed backgrounds", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"input");
    try {
        await page.setContent(`<style>body{margin:0;height:2000px}
            nav{height:72px;background:linear-gradient(#eee,#eee)}
            a{font:24px/60px Arial;color:white;text-decoration:none}
            input{margin-top:100px}</style>
            <nav><a href="/">Home</a></nav><input aria-label="Filter">`);
        await page.locator("input").focus();
        await session.scan();
        await page.evaluate(()=>{
            const range = document.createRange();
            range.selectNodeContents(document.querySelector("a"));
            scrollTo(0,Math.ceil(range.getBoundingClientRect().bottom)-1);
        });
        const captures = [];
        const original = page.screenshot.bind(page);
        page.screenshot = options=>{
            captures.push(options.clip);
            return original(options);
        };
        const edge = await session.scan();
        assert.equal(edge.path,"edge");
        assert.equal(captures.length,1);
        assert.ok(captures[0].height <= 4);
        assert.deepEqual(edge.result.viewports,(await auditPage(page)).result.viewports);
        assert.ok(edge.findings.some(item=>item.kind==="pixel-contrast"));
        await page.locator("nav").evaluate(nav=>nav.style.background="linear-gradient(black,black)");
        const updated = await session.scan();
        assert.equal(updated.mode,"full");
        assert.deepEqual(updated.result.viewports,(await auditPage(page)).result.viewports);
        assert.ok(!updated.findings.some(item=>item.kind==="pixel-contrast"));
        assert.equal(await page.locator("[data-loupe-pixel-id]").count(),0);
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("vertical scroll rescores measured glyph rows and recaptures newly exposed text", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"input");
    try {
        await page.setContent(`<style>body{margin:0;height:2000px}
            label{display:block;color:white;font:20px/40px Arial;background:linear-gradient(#eee,#bbb)}
            input{margin-top:120px}</style><label for="edit">Shipping address</label><input id="edit">`);
        await page.locator("input").focus();
        const compare = async offset => {
            await page.evaluate(y=>scrollTo(0,y),offset);
            const result = await session.scan();
            assert.deepEqual(result.result.viewports,(await auditPage(page)).result.viewports);
            assert.ok(result.findings.some(item=>item.kind==="pixel-contrast"));
            return result;
        };
        assert.equal((await compare(18)).mode,"full");
        assert.equal((await compare(24)).path,"pixels");
        assert.equal((await compare(30)).mode,"full");
        assert.equal((await compare(0)).mode,"full");
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("contrast reuse stops when a background icon reaches the label", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"#draft");
    try {
        const svg = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="150" height="50"><rect width="150" height="50" fill="#222"/></svg>');
        await page.setContent(`<style>body {background:white}
            label {display:block;color:#333;font:20px/50px Arial;padding-left:180px;
                background:url("data:image/svg+xml,${svg}") no-repeat 0 50%}</style>
            <input id="draft" aria-label="Draft"><label for="draft">Read</label>`);
        await page.locator("input").focus();
        await session.scan();
        const compare = async () => {
            const result = await session.scan();
            assert.deepEqual(result.result.viewports,(await auditPage(page)).result.viewports);
            assert.equal(await page.locator("[data-loupe-pixel-id]").count(),0);
            return result;
        };
        await page.locator("label").evaluate(node=>node.textContent="Review it");
        assert.equal((await compare()).path,"pixels");
        await page.locator("label").evaluate(node=>node.style.paddingLeft="12px");
        const result = await compare();
        assert.equal(result.mode,"full");
        assert.ok(result.findings.some(item=>item.kind==="pixel-contrast"));
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("center intercepts and stuck disclosures match native clicks as React-style state changes", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    const page = await browser.newPage();
    const session = createIncrementalAudit(page,"#edit");
    try {
        await page.setContent(`<style>
            section {position:relative;width:200px}
            button {width:200px;height:60px}
            #glass {position:absolute;top:0;left:80px;width:40px;height:60px;opacity:0;background:red}
        </style><input id="edit" aria-label="Draft">
        <section><button id="more" aria-expanded="false" aria-controls="details">More</button>
        <div id="glass"></div></section><div id="details" role="region" hidden>Details</div>
        <script>document.querySelector("button").onclick = event => {
            event.currentTarget.setAttribute("aria-expanded","true");
        }</script>`);
        const input = page.locator("#edit");
        const button = page.locator("#more");
        const compare = async () => {
            await input.focus();
            const actual = await session.scan();
            assert.deepEqual(actual.result.viewports,(await auditPage(page)).result.viewports);
            return [...actual.findings,...actual.warnings];
        };
        const initial = await compare();
        const center = initial.find(item=>item.kind==="click-center-blocked");
        assert.equal(center.hitTest.samples,1);
        assert.equal(center.hitTest.during,1);
        assert.equal(center.hitTest.before,0);
        assert.equal(center.hitTest.restored,0);
        assert.equal(await button.getAttribute("aria-expanded"),"false");
        const rect = await button.boundingBox();
        await page.mouse.click(rect.x+100,rect.y+30);
        assert.equal(await button.getAttribute("aria-expanded"),"false");
        await page.mouse.click(rect.x+15,rect.y+30);
        assert.ok((await compare()).some(item=>item.kind==="expanded-panel-hidden"));
        await page.locator("#glass").evaluate(node=>{
            node.style.left="0";
            node.style.width="100%";
        });
        const blocked = await compare();
        assert.equal(blocked.find(item=>item.kind==="click-intercepted").hitTest.samples,5);
        assert.ok(!blocked.some(item=>item.kind==="click-center-blocked"));
        await page.locator("#glass").evaluate(node=>node.style.pointerEvents="none");
        await page.locator("#details").evaluate(node=>node.hidden=false);
        assert.ok(!(await compare()).some(item=>["click-center-blocked","expanded-panel-hidden","click-intercepted"].includes(item.kind)));
    } finally {
        await session.dispose();
        await browser.close();
    }
});

test("click-intercepted catches transparent surfaces but respects visible menus and pass-through layers", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><title>Overlay hit tests</title>
    <style>
        section { position: relative; margin: 16px; }
        button { width: 100%; height: 64px; }
        .overlay { position: absolute; inset: 0; z-index: 2; background: white; opacity: 0; }
        .overlay span { display: block; height: 100%; }
        .pass { pointer-events: none; }
        .visible { opacity: 1; }
        .partial { width: 40%; }
    </style></head><body>
        <section><button id="book">Book</button><div class="overlay" aria-hidden="true"></div></section>
        <section><button id="child">Continue</button><div class="overlay"><span></span></div></section>
        <section><button id="pass">Save</button><div class="overlay pass"></div></section>
        <section><button id="menu">Options</button><div class="overlay visible" role="menu">Menu</div></section>
        <section><button id="partial">Back</button><div class="overlay partial"></div></section>
        <section><button id="panel">Manage</button><div class="overlay visible">Panel</div></section>
    </body></html>`;
    await withHtml(html, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.mobile], crawl: false, noScreenshots: true });
        const blocked = result.viewports[0].base.findings.filter((item) => item.kind === "click-intercepted");
        assert.deepEqual(blocked.map((item) => item.selector).sort(), ["#book", "#child"], formatSummary(result));
        for (const finding of blocked) {
            assert.match(finding.message, /div\.overlay .*opacity: 0\)/);
            assert.equal(finding.hitTest?.during, 5);
            assert.match(finding.hitTest.css, /div\.overlay \{ pointer-events: none; \}/);
        }
        assert.match(formatAgentSummary(result), /hits: 0\/5 before, 5\/5 with temporary CSS, 0\/5 after rollback/);
        assert.equal(result.passed, false);
    });
});

test("hit tests isolate generated layers, restore the page and dispatch no clicks", async () => {
    const browser = await launchBrowser(loadPlaywright([process.cwd()]));
    try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await page.setContent(`<!doctype html><html lang="en"><head><title>Cards</title><style>
            section { position: relative; margin: 12px; }
            button { width: 100%; height: 48px; }
            #a::after, #b::before, #free::after, #cover, #a::before {
                content: ""; position: absolute; inset: 0; z-index: 3;
            }
            #free::after, #a::before { pointer-events: none; }
            #cover { background: white; opacity: 0; pointer-events: auto; }
            </style></head><body>
            <section id="a"><button id="save">Save</button></section>
            <section id="b"><button id="play">Play</button></section>
            <section id="free"><button id="go">Go</button></section>
            <section><button id="order">Order</button><div id="cover"></div></section>
            </body></html>`);
        await page.evaluate(() => {
            window.existingSheet = new CSSStyleSheet();
            document.adoptedStyleSheets = [window.existingSheet];
            window.clicks = 0;
            document.addEventListener("click", () => window.clicks++);
        });
        const snapshot = () => page.evaluate(() => ({
            original: document.adoptedStyleSheets.length === 1 && document.adoptedStyleSheets[0] === window.existingSheet,
            clicks: window.clicks,
            html: document.body.innerHTML,
            hits: [...document.querySelectorAll("button")].map(button => {
                const box = button.getBoundingClientRect();
                return document.elementFromPoint(box.left + 16, box.top + 16).id;
            }),
        }));
        const before = await snapshot();
        assert.deepEqual(before.hits, ["a", "b", "go", "cover"]);
        for (let attempt = 0; attempt < 2; attempt++) {
            const report = await auditPage(page, { checkFocus: false });
            const issues = report.findings.filter(item => item.kind === "click-intercepted");
            assert.deepEqual(issues.map(item => item.selector), ["#save", "#play", "#order"]);
            assert.deepEqual(issues.map(item => item.hitTest.selector), ["#a::after", "#b::before", "#cover"]);
            for (const { hitTest } of issues) {
                assert.deepEqual([hitTest.samples, hitTest.before, hitTest.during, hitTest.restored], [5, 0, 5, 0]);
            }
            assert.match(issues[2].cssRule, /#cover/);
            assert.match(report.summary, /trial: #a::after/);
            assert.match(report.agentSummary, /trial: #b::before/);
            assert.deepEqual(await snapshot(), before);
        }
        // An interrupted browser read must never leave the trial active.
        await page.evaluate(() => {
            const original = document.elementFromPoint.bind(document);
            window.interrupted = 0;
            document.elementFromPoint = (x, y) => {
                if (document.adoptedStyleSheets.length > 1) {
                    window.interrupted++;
                    throw new Error("Interrupted hit test");
                }
                return original(x, y);
            };
        });
        const interrupted = await auditPage(page, { checkFocus: false });
        assert.ok(await page.evaluate(() => window.interrupted > 0));
        assert.deepEqual(await snapshot(), before);
        assert.ok(interrupted.findings.some(item => item.selector === "#order" && !item.hitTest));
        assert.doesNotMatch(interrupted.agentSummary, /trial:/);
        await page.evaluate(() => { delete document.elementFromPoint; });
        await page.addStyleTag({ content: "#a::after, #b::before, #cover { pointer-events: none; }" });
        assert.deepEqual((await snapshot()).hits, ["save", "play", "go", "order"]);
        const fixed = await auditPage(page, { checkFocus: false });
        assert.equal(fixed.findings.some(item => item.kind === "click-intercepted"), false);
    } finally {
        await browser.close();
    }
});

test("a second blocker, a partial recovery or an ambiguous selector cannot produce a CSS proof", async () => {
    const html = `<!doctype html><html lang="en"><head><title>Layer stacks</title><style>
        section { position: relative; margin: 12px; }
        button { height: 48px; width: 100%; }
        .layer { position: absolute; inset: 0; background: black; opacity: 0; }
        .half { width: 50%; }
        </style></head><body>
        <section><button id="stack">Stack</button><div class="layer"></div><div class="layer"></div></section>
        <section><button id="half">Half</button><div class="layer half"></div><div class="layer"></div></section>
        <section><button id="dup">Duplicate</button><div class="layer" id="shared"></div></section>
        <div id="shared"></div>
        </body></html>`;
    await withHtml(html, async (file) => {
        const result = await runProbe({ file, viewports: [VIEWPORT_PRESETS.mobile], crawl: false, noScreenshots: true });
        const issues = result.viewports[0].base.findings.filter(item => item.kind === "click-intercepted");
        assert.deepEqual(issues.map(item => item.selector), ["#stack", "#half", "#dup"]);
        assert.ok(issues.every(item => !item.hitTest));
        assert.doesNotMatch(formatAgentSummary(result), /trial:/);
    });
});

test("click-intercepted catches an invisible fixed backdrop after scrolling", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><title>Stale backdrop</title>
    <style>
        body { margin: 0; padding: 360px 24px 100vh; }
        button { width: 100%; height: 64px; }
        .backdrop { position: fixed; inset: 0; background: black; opacity: 0; }
    </style></head><body>
        <button id="submit">Submit</button><div class="backdrop"></div>
        <script>window.scrollTo(0, 200)</script>
    </body></html>`;
    await withHtml(html, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        const blocked = result.viewports[0].base.findings.find((item) => item.kind === "click-intercepted");
        assert.equal(blocked?.selector, "#submit", formatSummary(result));
        assert.match(blocked.message, /div\.backdrop .*opacity: 0\)/);
    });
});

test("click-intercepted ignores controls scrolled behind sticky chrome when scrollY > 2 while catching static overlays", async () => {
    const scrolledHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: system-ui, sans-serif; }
      header { position: sticky; top: 0; height: 60px; background: #111; color: #fff; z-index: 30; }
      .spacer { height: 220px; }
      button.target { height: 40px; padding: 0 16px; }
      .tail { height: 1200px; }
    </style></head>
    <body>
      <header>Sticky Header</header>
      <div class="spacer"></div>
      <button type="button" class="target">Target</button>
      <div class="tail"></div>
      <script>window.scrollTo(0, 220);</script>
    </body></html>`;

    await withHtml(scrolledHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.findings.some((item) => item.kind === "click-intercepted"), false, formatSummary(result));
    });

    const staticCoveredHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: system-ui, sans-serif; }
      header { position: fixed; top: 0; left: 0; right: 0; height: 60px; background: #111; color: #fff; z-index: 30; }
      button.target { position: relative; top: 10px; left: 20px; height: 40px; padding: 0 16px; }
    </style></head>
    <body>
      <header>Fixed Header</header>
      <button type="button" class="target">Covered</button>
    </body></html>`;

    await withHtml(staticCoveredHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.findings.some((item) => item.kind === "click-intercepted"), formatSummary(result));
    });
});

test("isVisible excludes links inside closed <details> while keeping <summary> visible", async () => {
    const closedDetailsHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      summary { cursor: pointer; padding: 8px 0; }
      .cover { position: relative; margin-top: -12px; height: 60px; background: #fff; border: 1px solid #d4d4d8; z-index: 5; }
    </style></head>
    <body>
      <details><summary>Method</summary><p><a href="/data.json">Download results</a></p></details>
      <div class="cover">Next section table cell</div>
    </body></html>`;

    await withHtml(closedDetailsHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.findings.some((item) => item.kind === "click-intercepted"), false, formatSummary(result));
    });
});

test("action-overload honors data-loupe-ignore", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; background: #fff; font-family: system-ui, sans-serif; }
      .row { display: flex; gap: 12px; }
      .cta { background: #111; color: #fff; border: 0; padding: 10px 16px; }
    </style></head>
    <body>
      <div class="row" id="active"><button class="cta">Save</button><button class="cta">Publish</button></div>
      <div class="row" id="ignored" data-loupe-ignore="action-overload"><button class="cta">Save</button><button class="cta">Publish</button></div>
    </body></html>`;
    await withHtml(html, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        const hits = result.viewports[0].base.warnings.filter((item) => item.kind === "action-overload");
        assert.equal(hits.length, 1, JSON.stringify(hits));
        assert.ok(hits[0].element.includes("#active"), JSON.stringify(hits));
    });
});

test("Impeccable anti-slop DOM detectors flag slop and honor data-loupe-ignore", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; background: #fff; color: #111; font-family: system-ui, sans-serif; }
      .grad { font-size: 32px; background-image: linear-gradient(90deg, #6366f1, #06b6d4); -webkit-background-clip: text; background-clip: text; color: transparent; -webkit-text-fill-color: transparent; } /* house-lint-disable-line ui/no-gradient-text -- fixture testing gradient-text-slop detector */
      .sidetab { width: 240px; height: 48px; padding: 12px; border-left: 4px solid #6366f1; } /* house-lint-disable-line ui/no-accent-left-border -- fixture testing side-tab-border detector */
      .outer { width: 320px; padding: 16px; border: 1px solid #d4d4d8; }
      .inner { width: 240px; height: 80px; border: 1px solid #d4d4d8; padding: 12px; }
      .tiny { font-size: 9px; }
    </style></head>
    <body>
      <h1 class="grad">Gradient headline</h1>
      <h1 class="grad" data-loupe-ignore="gradient-text-slop">Allowed gradient</h1>
      <div class="sidetab">Callout card</div>
      <div class="sidetab" data-loupe-ignore="side-tab-border">Allowed callout</div>
      <div class="outer"><div class="inner">Nested panel</div></div>
      <div class="outer" data-loupe-ignore="nested-card-borders"><div class="inner">Allowed panel</div></div>
      <p class="tiny">Too small copy</p>
      <p class="tiny" data-loupe-ignore="micro-text-floor">Allowed tiny</p>
      <p class="normal" style="font-size: 14px">Readable copy</p>
    </body></html>`;
    await withHtml(html, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        const warns = result.viewports[0].base.warnings;
        for (const kind of ["gradient-text-slop", "side-tab-border", "nested-card-borders", "micro-text-floor"]) {
            const hits = warns.filter((item) => item.kind === kind);
            assert.equal(hits.length, 1, `${kind}: ${JSON.stringify(hits)}`);
        }
    });
});
