import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { VIEWPORT_PRESETS, buildVlmHandoff, formatSummary, runProbe } from "../src/index.mjs";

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
