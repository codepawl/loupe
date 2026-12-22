import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { VIEWPORT_PRESETS, formatSummary, runProbe } from "../src/index.mjs";

async function withFixture(html, callback) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-fixture-"));
    const filePath = path.join(directory, "index.html");
    fs.writeFileSync(filePath, html, "utf8");
    const screenshotDirectory = path.join(directory, "shots");
    try {
        return await callback(filePath, screenshotDirectory);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
}

test("clean responsive page passes with zero findings", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { padding: 12px 16px; border-bottom: 1px solid #ddd; }
      main { padding: 16px; }
      button { min-height: 36px; padding: 6px 12px; }
    </style></head>
    <body>
      <header><nav><a href="#about">About</a></nav></header>
      <main>
        <h1 id="about">Clean page</h1>
        <p>Everything fits cleanly inside desktop and mobile viewports.</p>
        <button type="button" aria-pressed="false" onclick="this.setAttribute('aria-pressed', this.getAttribute('aria-pressed') === 'true' ? 'false' : 'true')">Toggle</button>
      </main>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.mobile],
            crawl: true,
            maxStates: 4,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
        assert.equal(result.totalFindings, 0);
    });
});

test("detects real top-of-page text occlusion at scrollY = 0", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { position: fixed; top: 0; left: 0; right: 0; height: 60px; background: #111; color: #fff; }
      h1 { margin: 16px 16px 0; font-size: 20px; }
    </style></head>
    <body>
      <header>Site Header</header>
      <main><h1>Covered Heading</h1></main>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, false);
        const kinds = result.viewports[0].base.findings.map((finding) => finding.kind);
        assert.ok(kinds.includes("text-occluded"));
    });
});

test("ignores scrolled-past content behind sticky header when scrollY > 2", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { position: fixed; top: 0; left: 0; right: 0; height: 56px; background: #111; color: #fff; }
      .spacer { height: 700px; padding-top: 80px; }
      section { padding: 80px 16px 900px; scroll-margin-top: 72px; }
    </style></head>
    <body>
      <header>Sticky Header</header>
      <div class="spacer"><p>Scrolled past note behind sticky bar.</p></div>
      <section id="target"><h2>Target Section</h2></section>
      <script>window.scrollTo(0, 700);</script>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.mobile],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 50,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
        assert.equal(result.totalFindings, 0);
    });
});

test("scopes modal backdrop checks and dismisses with Escape before continuing crawl", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; padding: 20px; }
      header { padding: 8px 0; }
      .backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; }
      .backdrop[hidden] { display: none; }
      .dialog { background: #fff; padding: 20px; width: 280px; }
      button { min-height: 36px; margin-right: 8px; }
    </style></head>
    <body>
      <header><nav><button type="button" id="open-search" aria-expanded="false">Search</button></nav></header>
      <main>
        <p>Background text that sits behind the modal backdrop.</p>
        <button type="button" aria-pressed="false" onclick="this.setAttribute('aria-pressed', 'true')">After Modal</button>
      </main>
      <div class="backdrop" id="modal" hidden>
        <div role="dialog" aria-modal="true" class="dialog">
          <input type="text" aria-label="Search input">
          <button type="button">Result One</button>
        </div>
      </div>
      <script>
        const trigger = document.getElementById("open-search");
        const modal = document.getElementById("modal");
        trigger.addEventListener("click", () => {
          modal.hidden = false;
          trigger.setAttribute("aria-expanded", "true");
        });
        document.addEventListener("keydown", (event) => {
          if (event.key === "Escape") {
            modal.hidden = true;
            trigger.setAttribute("aria-expanded", "false");
          }
        });
      </script>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 4,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
        assert.equal(result.viewports[0].statesWithNewIssues.length, 0);
    });
});

test("catches real overlapping buttons inside an open dialog without undefined output", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; padding: 20px; }
      .backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.45); display: flex; align-items: center; justify-content: center; }
      .backdrop[hidden] { display: none; }
      .dialog { position: relative; background: #fff; width: 300px; height: 140px; padding: 16px; }
      .first, .second { position: absolute; top: 56px; width: 120px; height: 40px; }
      .first { left: 20px; }
      .second { left: 80px; }
    </style></head>
    <body>
      <button type="button" id="open-modal" aria-expanded="false">Open Modal</button>
      <div class="backdrop" id="modal" hidden>
        <div role="dialog" aria-modal="true" class="dialog">
          <button type="button" class="first">Action A</button>
          <button type="button" class="second">Action B</button>
        </div>
      </div>
      <script>
        const trigger = document.getElementById("open-modal");
        const modal = document.getElementById("modal");
        trigger.addEventListener("click", () => {
          modal.hidden = false;
          trigger.setAttribute("aria-expanded", "true");
        });
      </script>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, false);
        const stateIssues = result.viewports[0].statesWithNewIssues;
        assert.equal(stateIssues.length, 1);
        assert.equal(stateIssues[0].findings[0].kind, "overlap");
        const summary = formatSummary(result);
        assert.doesNotMatch(summary, /undefined/);
    });
});

test("skips already-active segmented switch buttons from deadControls", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>button { min-height: 36px; padding: 6px 12px; }</style></head>
    <body>
      <div role="group" aria-label="Rate">
        <button type="button" id="low" aria-pressed="true">240 Hz</button>
        <button type="button" id="high" aria-pressed="false">480 Hz</button>
      </div>
      <script>
        const low = document.getElementById("low");
        const high = document.getElementById("high");
        low.addEventListener("click", () => {
          low.setAttribute("aria-pressed", "true");
          high.setAttribute("aria-pressed", "false");
        });
        high.addEventListener("click", () => {
          low.setAttribute("aria-pressed", "false");
          high.setAttribute("aria-pressed", "true");
        });
      </script>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 4,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
        assert.deepEqual(result.viewports[0].deadControls, []);
    });
});

test("ignores vertically stacked details siblings and catches horizontal row shift", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { font-family: sans-serif; padding: 16px; }
      summary { min-height: 36px; line-height: 36px; cursor: pointer; }
      .panel { height: 220px; }
    </style></head>
    <body>
      <div>
        <details><summary>First section</summary><div class="panel">Tall content</div></details>
        <details><summary>Second section</summary><div class="panel">More content</div></details>
      </div>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.mobile],
            crawl: true,
            maxStates: 2,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const shiftHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { font-family: sans-serif; padding: 16px; }
      .row { display: flex; align-items: center; gap: 16px; }
      button { min-height: 36px; }
      #extra { height: 80px; }
    </style></head>
    <body>
      <div class="row">
        <button type="button" id="toggle" aria-expanded="false">Show Details</button>
        <button type="button" id="sibling">Sibling Action</button>
      </div>
      <script>
        const toggle = document.getElementById("toggle");
        const sibling = document.getElementById("sibling");
        toggle.addEventListener("click", () => {
          toggle.setAttribute("aria-expanded", "true");
          sibling.style.marginTop = "96px";
        });
      </script>
    </body></html>`;
    await withFixture(shiftHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, false);
        const shiftFinding = result.viewports[0].statesWithNewIssues[0].findings.find(
            (finding) => finding.kind === "disclosure-sibling-shift"
        );
        assert.ok(shiftFinding, formatSummary(result));
        assert.match(shiftFinding.message, /shifted/);
    });
});

test("catches horizontal overflow, broken image, and unlabeled button", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      .wide { width: 1600px; height: 20px; }
      button { width: 32px; height: 32px; }
    </style></head>
    <body>
      <div class="wide">Too wide</div>
      <img src="/missing.png" alt="Broken">
      <button type="button"></button>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 100,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, false);
        const kinds = new Set(result.viewports[0].base.findings.map((finding) => finding.kind));
        assert.ok(kinds.has("horizontal-overflow"));
        assert.ok(kinds.has("broken-image"));
        assert.ok(kinds.has("unlabeled-control"));
    });
});

test("detects orphan flex wrap and ignores single row or balanced 2x2 grid", async () => {
    const orphanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 20px; font-family: sans-serif; }
      .pills { display: flex; flex-wrap: wrap; gap: 6px; width: 440px; }
      .pills button { height: 34px; padding: 0 14px; white-space: nowrap; }
    </style></head>
    <body>
      <div class="pills">
        <button type="button">Antigravity</button>
        <button type="button">Codex Provider</button>
        <button type="button">Claude Code CLI</button>
        <button type="button">Ollama / OpenAI</button>
      </div>
    </body></html>`;
    await withFixture(orphanHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, false);
        const orphan = result.viewports[0].base.findings.find((finding) => finding.kind === "orphan-wrap");
        assert.ok(orphan, formatSummary(result));
        assert.match(orphan.message, /3\+1/);
    });

    const cleanRowHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 20px; font-family: sans-serif; }
      .pills { display: flex; flex-wrap: wrap; gap: 6px; width: 560px; }
      .pills button { height: 34px; padding: 0 12px; white-space: nowrap; }
    </style></head>
    <body>
      <div class="pills">
        <button type="button">Antigravity</button>
        <button type="button">Codex</button>
        <button type="button">Claude Code</button>
        <button type="button">Ollama / OpenAI</button>
      </div>
    </body></html>`;
    await withFixture(cleanRowHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const balancedGridHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 20px; font-family: sans-serif; }
      .pills { display: flex; flex-wrap: wrap; gap: 6px; width: 320px; }
      .pills button { width: 150px; height: 34px; }
    </style></head>
    <body>
      <div class="pills">
        <button type="button">Antigravity</button>
        <button type="button">Codex</button>
        <button type="button">Claude Code</button>
        <button type="button">Ollama / API</button>
      </div>
    </body></html>`;
    await withFixture(balancedGridHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("detects nested vertical scroll inside floating overlay and passes single scroll", async () => {
    const nestedHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      .popover { position: fixed; top: 40px; left: 40px; width: 280px; height: 180px; overflow-y: auto; background: #fff; border: 1px solid #ccc; }
      .inner { height: 120px; overflow-y: auto; }
      .row { height: 50px; }
      .spacer { height: 140px; }
    </style></head>
    <body>
      <div class="popover" role="menu">
        <div class="inner">
          <div class="row">Option 1</div>
          <div class="row">Option 2</div>
          <div class="row">Option 3</div>
          <div class="row">Option 4</div>
        </div>
        <div class="spacer">Extra</div>
      </div>
    </body></html>`;
    await withFixture(nestedHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, false);
        assert.ok(
            result.viewports[0].base.findings.some((finding) => finding.kind === "nested-scroll"),
            formatSummary(result)
        );
    });

    const singleScrollHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      .popover { position: fixed; top: 40px; left: 40px; width: 280px; height: 180px; overflow-y: auto; background: #fff; border: 1px solid #ccc; }
      .row { height: 50px; }
    </style></head>
    <body>
      <div class="popover" role="menu">
        <div class="row">Option 1</div>
        <div class="row">Option 2</div>
        <div class="row">Option 3</div>
        <div class="row">Option 4</div>
        <div class="row">Option 5</div>
      </div>
    </body></html>`;
    await withFixture(singleScrollHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("detects all-disabled floating menu and ignores menus with an enabled item", async () => {
    const disabledHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      .menu { position: fixed; top: 40px; left: 40px; width: 200px; background: #fff; border: 1px solid #ddd; display: flex; flex-direction: column; }
      .menu button { height: 34px; text-align: left; }
    </style></head>
    <body>
      <div class="menu" role="menu">
        <button type="button" disabled>Export Markdown</button>
        <button type="button" disabled>Export JSONL</button>
        <button type="button" disabled>Fork thread</button>
      </div>
    </body></html>`;
    await withFixture(disabledHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, false);
        assert.ok(
            result.viewports[0].base.findings.some((finding) => finding.kind === "all-disabled-menu"),
            formatSummary(result)
        );
    });

    const enabledHtml = disabledHtml.replace("<button type=\"button\" disabled>Fork thread</button>", "<button type=\"button\">Fork thread</button>");
    await withFixture(enabledHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("detects undismissible popover on outside click and passes dismissible popover", async () => {
    const stuckHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 20px; font-family: sans-serif; }
      button { height: 36px; padding: 0 12px; }
      .menu { position: absolute; top: 70px; left: 20px; width: 180px; background: #fff; border: 1px solid #ddd; display: flex; flex-direction: column; }
    </style></head>
    <body>
      <button type="button" id="trigger" aria-haspopup="menu" aria-expanded="false">More</button>
      <div class="menu" id="menu" role="menu" hidden>
        <button type="button">Copy</button>
        <button type="button">Export</button>
      </div>
      <script>
        const trigger = document.getElementById("trigger");
        const menu = document.getElementById("menu");
        trigger.addEventListener("click", () => {
          const open = menu.hidden;
          menu.hidden = !open;
          trigger.setAttribute("aria-expanded", String(open));
        });
      </script>
    </body></html>`;
    await withFixture(stuckHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, false);
        const stateFinding = result.viewports[0].statesWithNewIssues
            .flatMap((state) => state.findings || [])
            .find((finding) => finding.kind === "undismissible-popover");
        assert.ok(stateFinding, formatSummary(result));
    });

    const dismissibleHtml = stuckHtml.replace(
        "</script>",
        `document.addEventListener("click", (event) => {
          if (!menu.contains(event.target) && event.target !== trigger) {
            menu.hidden = true;
            trigger.setAttribute("aria-expanded", "false");
          }
        });
        </script>`
    );
    await withFixture(dismissibleHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("warns on duplicate search inputs and redundant back controls without false positives", async () => {
    const duplicateHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { padding: 12px 16px; display: flex; gap: 12px; }
      main { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
      button { height: 34px; width: 140px; }
      input { height: 32px; width: 220px; }
    </style></head>
    <body>
      <header>
        <button type="button">Back</button>
        <input type="search" placeholder="Search threads">
      </header>
      <main>
        <button type="button">Back to chats</button>
        <input type="search" placeholder="Search settings">
      </main>
    </body></html>`;
    await withFixture(duplicateHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: false,
        });
        assert.equal(result.passed, true, formatSummary(result));
        const duplicateWarnings = result.viewports[0].base.warnings.filter((warning) => warning.kind === "duplicate-control");
        assert.equal(duplicateWarnings.length, 2, formatSummary(result));

        const strictResult = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: true,
        });
        assert.equal(strictResult.passed, false);
    });

    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { padding: 12px 16px; display: flex; gap: 12px; }
      main { padding: 16px; }
      button { height: 34px; }
      input { height: 32px; }
    </style></head>
    <body>
      <header>
        <button type="button">Back</button>
        <input type="search" placeholder="Search settings">
      </header>
      <main><p>Single search and single back button.</p></main>
    </body></html>`;
    await withFixture(cleanHtml, async (filePath, screenshotDirectory) => {
        const result = await runProbe({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            maxStates: 0,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
            strictWarnings: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
        assert.equal(result.totalWarnings, 0);
    });
});
