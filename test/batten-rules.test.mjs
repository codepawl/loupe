import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { VIEWPORT_PRESETS, formatSummary, runProbe } from "../src/index.mjs";

function makeTempDir(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function withHtml(html, callback) {
    const tempDir = makeTempDir("loupe-batten-");
    const htmlPath = path.join(tempDir, "index.html");
    fs.writeFileSync(htmlPath, html, "utf8");
    try {
        await callback(htmlPath);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

test("popover-covers-trigger catches menu covering its own trigger and passes offset menu", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 200px 40px; font-family: system-ui, sans-serif; }
      .wrap { position: relative; display: inline-block; }
      button.more { width: 40px; height: 32px; }
      .menu { position: absolute; top: -10px; left: -10px; width: 160px; height: 120px; background: #fff; border: 1px solid #d4d4d8; z-index: 20; }
      .menu[hidden] { display: none; }
    </style></head>
    <body>
      <div class="wrap">
        <button type="button" class="more" aria-haspopup="menu" aria-expanded="false">...</button>
        <div class="menu" role="menu" hidden><button type="button">Edit</button><button type="button">Delete</button></div>
      </div>
      <script>
        const trigger = document.querySelector(".more");
        const menu = document.querySelector(".menu");
        trigger.addEventListener("click", () => { menu.hidden = false; trigger.setAttribute("aria-expanded", "true"); });
        document.addEventListener("keydown", (event) => { if (event.key === "Escape") { menu.hidden = true; trigger.setAttribute("aria-expanded", "false"); } });
      </script>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: true, maxStates: 2, noScreenshots: true });
        assert.equal(result.passed, false, formatSummary(result));
        const allFindings = result.viewports[0].statesWithNewIssues.flatMap((state) => state.findings || []);
        assert.ok(allFindings.some((finding) => finding.kind === "popover-covers-trigger"), formatSummary(result));
    });

    const cleanHtml = brokenHtml.replace("top: -10px; left: -10px;", "top: 38px; left: 0;");
    await withHtml(cleanHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: true, maxStates: 2, noScreenshots: true });
        const allFindings = result.viewports[0].statesWithNewIssues.flatMap((state) => state.findings || []);
        assert.equal(allFindings.some((finding) => finding.kind === "popover-covers-trigger"), false, formatSummary(result));
    });
});

test("trigger-position-jump warns when clicking a tab jumps the trigger vertically", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      #banner { height: 0; overflow: hidden; }
      #banner.open { height: 48px; }
      button { height: 34px; padding: 0 14px; }
    </style></head>
    <body>
      <div id="banner">Extra banner</div>
      <div role="tablist"><button type="button" role="tab" aria-selected="false" id="switch">Switch</button></div>
      <script>
        document.getElementById("switch").addEventListener("click", (event) => {
          document.getElementById("banner").classList.add("open");
          event.currentTarget.setAttribute("aria-selected", "true");
        });
      </script>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: true, maxStates: 2, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "trigger-position-jump"), formatSummary(result));
    });
});

test("empty-layout-pane catches empty sidebar inside modal and passes populated sidebar", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      .dialog { display: flex; width: 520px; height: 280px; border: 1px solid #d4d4d8; border-radius: 12px; }
      aside { width: 208px; background: #f4f4f5; }
      .form { flex: 1; padding: 20px; }
    </style></head>
    <body>
      <div class="dialog" role="dialog" aria-label="Edit provider">
        <aside></aside>
        <div class="form"><h2>Edit provider</h2><p>Form fields here.</p></div>
      </div>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.passed, false, formatSummary(result));
        assert.ok(result.viewports[0].base.findings.some((item) => item.kind === "empty-layout-pane"), formatSummary(result));
    });

    const cleanHtml = brokenHtml.replace("<aside></aside>", "<aside><button type=\"button\">OpenAI</button></aside>");
    await withHtml(cleanHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(result.viewports[0].base.findings.some((item) => item.kind === "empty-layout-pane"), false, formatSummary(result));
    });
});

test("main-content-collapsed catches main hidden at tablet width while sidebar remains visible", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; display: flex; min-height: 100vh; font-family: system-ui, sans-serif; }
      aside { width: 280px; background: #f4f4f5; padding: 16px; }
      main { flex: 1; padding: 24px; display: none; }
      @media (min-width: 1024px) { main { display: block; } }
    </style></head>
    <body>
      <aside><h2>Sidebar</h2><p>Always visible.</p></aside>
      <main><h1>Chat thread</h1><p>Main content.</p></main>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.tablet],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(result.passed, false, formatSummary(result));
        const tabletReport = result.viewports.find((report) => report.viewport === VIEWPORT_PRESETS.tablet.name);
        assert.ok(tabletReport.base.findings.some((item) => item.kind === "main-content-collapsed"), formatSummary(result));
    });
});

test("vertical-align-drift warns on unaligned flex row and passes centered row", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      .row { display: flex; align-items: flex-start; gap: 10px; height: 40px; }
      .title { font-size: 20px; line-height: 32px; }
      .sub { font-size: 11px; line-height: 14px; }
    </style></head>
    <body><div class="row"><span class="title">Command</span><span class="sub">Meta</span></div></body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "vertical-align-drift"), formatSummary(result));
    });

    const cleanHtml = brokenHtml.replace("align-items: flex-start;", "align-items: center;");
    await withHtml(cleanHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true, strictWarnings: true });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("vertical-align-drift catches centered flex row and inline mixed-font baseline drift while ignoring sup/sub/KPI", async () => {
    const centeredMixedBroken = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      .meta { display: flex; align-items: center; gap: 6px; height: 22px; font-size: 13px; }
      .meta svg { width: 14px; height: 14px; flex-shrink: 0; }
      .meta code { font-family: ui-monospace, monospace; font-size: 12px; transform: translateY(3px); }
    </style></head>
    <body>
      <div class="meta">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/></svg>
        <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12"/></svg>
        <span>batten, Codex</span>
        <code>ChatCut/chatcut-mcp.cmd</code>
      </div>
    </body></html>`;

    await withHtml(centeredMixedBroken, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "vertical-align-drift"), formatSummary(result));
    });

    const centeredMixedClean = centeredMixedBroken.replace("transform: translateY(3px);", "transform: none;");
    await withHtml(centeredMixedClean, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true, strictWarnings: true });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const inlineMixedBroken = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; font-size: 13px; }
      .line code { font-family: ui-monospace, monospace; font-size: 12px; vertical-align: -3px; }
    </style></head>
    <body><div class="line"><span>batten, Codex</span> <code>ChatCut/chatcut-mcp.cmd</code></div></body></html>`;

    await withHtml(inlineMixedBroken, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "vertical-align-drift"), formatSummary(result));
    });

    const inlineMixedClean = inlineMixedBroken.replace("vertical-align: -3px;", "vertical-align: baseline;");
    await withHtml(inlineMixedClean, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true, strictWarnings: true });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const guardsClean = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      .kpi { display: flex; align-items: baseline; gap: 4px; }
      .kpi .val { font-size: 26px; font-weight: 600; }
      .kpi .unit { font-size: 12px; color: #52525b; }
      .formula { font-size: 14px; }
    </style></head>
    <body>
      <div class="kpi"><span class="val">$142</span><span class="unit">/mo</span></div>
      <p class="formula"><span>x</span><sup>2</sup> + <span>y</span><sub>i</sub></p>
    </body></html>`;

    await withHtml(guardsClean, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true, strictWarnings: true });
        assert.equal(result.viewports[0].base.warnings.some((item) => item.kind === "vertical-align-drift"), false, formatSummary(result));
    });
});

test("column-action-misaligned warns on zig-zagging Edit buttons and passes aligned column", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      .list { width: 480px; display: flex; flex-direction: column; gap: 8px; }
      .item { display: flex; align-items: center; justify-content: space-between; height: 44px; padding: 0 12px; border: 1px solid #e4e4e7; }
      .item.mid button { margin-right: 18px; }
      .item.last button { margin-right: 36px; }
    </style></head>
    <body>
      <div class="list">
        <div class="item"><span>OpenAI</span><button type="button">Edit</button></div>
        <div class="item mid"><span>Anthropic</span><button type="button">Edit</button></div>
        <div class="item last"><span>Google</span><button type="button">Edit</button></div>
      </div>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "column-action-misaligned"), formatSummary(result));
    });
});

test("hover-geometry-shift warns when row hover bleeds beyond container with -mx-3", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 40px; font-family: system-ui, sans-serif; }
      .section { width: 420px; padding: 12px; border: 1px solid #e4e4e7; }
      .row { display: block; width: 100%; text-align: left; height: 40px; padding: 0 12px; border: 0; background: transparent; }
      .row:hover { background: #f4f4f5; margin-left: -12px; margin-right: -12px; width: calc(100% + 24px); }
    </style></head>
    <body>
      <div class="section">
        <button type="button" class="row">Search provider</button>
        <button type="button" class="row">Fallback mode</button>
      </div>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "hover-geometry-shift"), formatSummary(result));
    });
});

test("prose-block-cramped warns when table sits right against adjacent text and passes spacious margin", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      p { margin: 0; font-size: 15px; line-height: 1.5; }
      table { width: 420px; border-collapse: collapse; margin: 2px 0; }
      th, td { border: 1px solid #d4d4d8; padding: 8px 12px; text-align: left; }
    </style></head>
    <body>
      <main>
        <p>Summary above table.</p>
        <table><thead><tr><th>Name</th><th>Score</th></tr></thead><tbody><tr><td>loupe</td><td>100%</td></tr></tbody></table>
        <p>Note below table.</p>
      </main>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "prose-block-cramped"), formatSummary(result));
    });

    const cleanHtml = brokenHtml.replace("margin: 2px 0;", "margin: 16px 0;");
    await withHtml(cleanHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true, strictWarnings: true });
        assert.equal(result.passed, true, formatSummary(result));
    });
});
