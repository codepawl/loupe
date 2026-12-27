import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import test, { after, before } from "node:test";
import { fileURLToPath } from "node:url";
import { launchBrowser, loadPlaywright, collectSearchRoots } from "../src/browser.mjs";
import {
    VIEWPORT_PRESETS,
    formatAgentSummary,
    formatSummary,
    getDaemonStatePath,
    getDaemonStatus,
    runProbe,
    runProbeBatch,
    runViaDaemon,
    startDaemon,
    stopDaemon,
} from "../src/index.mjs";

let sharedBrowser = null;

before(async () => {
    const playwright = loadPlaywright(collectSearchRoots(process.cwd()));
    sharedBrowser = await launchBrowser(playwright);
});

after(async () => {
    if (sharedBrowser) {
        await sharedBrowser.close();
    }
});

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

function runWithSharedBrowser(options) {
    return runProbe({ ...options, browser: sharedBrowser });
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
      dialog { background: #fff; padding: 20px; width: 280px; border: 1px solid #d4d4d8; }
      dialog::backdrop { background: rgba(0,0,0,0.45); }
      button { min-height: 36px; margin-right: 8px; }
    </style></head>
    <body>
      <header><nav><button type="button" id="open-search" aria-expanded="false">Search</button></nav></header>
      <main>
        <p>Background text that sits behind the modal backdrop.</p>
        <button type="button" aria-pressed="false" onclick="this.setAttribute('aria-pressed', 'true')">After Modal</button>
      </main>
      <dialog id="modal">
        <input type="text" aria-label="Search input">
        <button type="button">Result One</button>
      </dialog>
      <script>
        const trigger = document.getElementById("open-search");
        const modal = document.getElementById("modal");
        trigger.addEventListener("click", () => {
          modal.showModal();
          trigger.setAttribute("aria-expanded", "true");
        });
        modal.addEventListener("close", () => {
          trigger.setAttribute("aria-expanded", "false");
        });
      </script>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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
        const result = await runWithSharedBrowser({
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

        const strictResult = await runWithSharedBrowser({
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
        <input type="search" placeholder="Search settings" aria-label="Search settings">
      </header>
      <main><p>Single search and single back button.</p></main>
    </body></html>`;
    await withFixture(cleanHtml, async (filePath, screenshotDirectory) => {
        const result = await runWithSharedBrowser({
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

test("runProbe accepts minimal options and launches its own browser with defaults", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; font-family: sans-serif; padding: 16px; }</style></head>
    <body><main><h1>Minimal</h1><p>Works without parseArguments.</p></main></body></html>`;
    await withFixture(html, async (filePath) => {
        const result = await runProbe({ file: filePath, waitMilliseconds: 0, noScreenshots: true });
        assert.equal(result.passed, true, formatSummary(result));
        assert.equal(result.viewports.length, 2);
        assert.equal(typeof result.durationMs, "number");
    });
});

test("ignores sticky header straddle after crawl scroll but catches straddle at scrollY = 0", async () => {
    const scrolledHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { position: sticky; top: 0; height: 56px; background: #fff; border-bottom: 1px solid #ddd; z-index: 10; padding: 8px 16px; box-sizing: border-box; }
      .hero { height: 760px; padding: 16px; }
      .card { display: block; height: 140px; margin: 16px; background: #f4f4f5; }
      .tabs { padding: 16px; display: flex; gap: 8px; }
      button { height: 34px; padding: 0 12px; }
      .spacer { height: 900px; }
    </style></head>
    <body>
      <header>Top bar</header>
      <div class="hero">Hero content</div>
      <a class="card" href="#details">Card passing behind sticky bar</a>
      <div class="tabs" role="tablist">
        <button type="button" role="tab" aria-selected="true">First</button>
        <button type="button" role="tab" aria-selected="false" onclick="this.setAttribute('aria-selected','true')">Second</button>
      </div>
      <div class="spacer" id="details"></div>
    </body></html>`;
    await withFixture(scrolledHtml, async (filePath, screenshotDirectory) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.mobile],
            crawl: true,
            maxStates: 2,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const topStraddleHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { position: fixed; top: 0; left: 0; right: 0; height: 56px; background: #111; color: #fff; z-index: 10; }
      a.straddle { position: relative; display: block; margin-top: 32px; height: 60px; width: 200px; background: #eee; }
      .spacer { height: 900px; }
    </style></head>
    <body>
      <header>Fixed Bar</header>
      <a class="straddle" href="#x">Cut by header</a>
      <div class="spacer"></div>
    </body></html>`;
    await withFixture(topStraddleHtml, async (filePath, screenshotDirectory) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
        });
        assert.equal(result.passed, false);
        assert.ok(result.viewports[0].base.findings.some((finding) => finding.kind === "surface-overlap"), formatSummary(result));
    });
});

test("waits for delayed modal close transition and screenshots stuck dialogs before cleanup", async () => {
    const delayedCloseHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 20px; font-family: sans-serif; }
      button { height: 34px; padding: 0 12px; }
      dialog { width: 260px; padding: 20px; }
    </style></head>
    <body>
      <button type="button" id="open" aria-expanded="false">Open Dialog</button>
      <div role="dialog" aria-modal="true" id="dlg" hidden style="position:fixed;inset:20% 30%;background:#fff;border:1px solid #ccc;padding:20px;">
        <p>Closing takes 220ms</p>
      </div>
      <script>
        const trigger = document.getElementById("open");
        const dlg = document.getElementById("dlg");
        trigger.addEventListener("click", () => {
          dlg.hidden = false;
          trigger.setAttribute("aria-expanded", "true");
        });
        document.addEventListener("keydown", (event) => {
          if (event.key === "Escape") {
            setTimeout(() => {
              dlg.hidden = true;
              trigger.setAttribute("aria-expanded", "false");
            }, 220);
          }
        });
      </script>
    </body></html>`;
    await withFixture(delayedCloseHtml, async (filePath, screenshotDirectory) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const stuckHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 20px; font-family: sans-serif; }
      button { height: 34px; padding: 0 12px; }
      #dlg { position: fixed; top: 80px; left: 80px; width: 260px; height: 140px; background: #fff; border: 1px solid #333; padding: 16px; }
    </style></head>
    <body>
      <button type="button" id="open" aria-expanded="false">Open Stuck</button>
      <div role="dialog" aria-modal="true" id="dlg" hidden>
        <p>Cannot dismiss with Escape</p>
      </div>
      <script>
        document.getElementById("open").addEventListener("click", () => {
          document.getElementById("dlg").hidden = false;
          document.getElementById("open").setAttribute("aria-expanded", "true");
        });
      </script>
    </body></html>`;
    await withFixture(stuckHtml, async (filePath, screenshotDirectory) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            waitMilliseconds: 0,
            screenshotsDirectory: screenshotDirectory,
        });
        assert.equal(result.passed, false);
        const stateIssue = result.viewports[0].statesWithNewIssues[0];
        assert.ok(stateIssue.findings.some((finding) => finding.kind === "undismissible-popover"), formatSummary(result));
        assert.ok(stateIssue.screenshot && fs.existsSync(stateIssue.screenshot));
        assert.ok(fs.statSync(stateIssue.screenshot).size > 0);
    });
});

test("does not double-count base findings when a crawled state adds a new finding", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 16px; font-family: sans-serif; }
      button.toggle { height: 34px; padding: 0 12px; }
      button.unlabeled { width: 32px; height: 32px; }
    </style></head>
    <body>
      <button type="button" class="unlabeled"></button>
      <button type="button" class="toggle" aria-expanded="false" onclick="
        this.setAttribute('aria-expanded', 'true');
        const extra = document.createElement('button');
        extra.className = 'unlabeled';
        extra.id = 'extra-btn';
        document.body.appendChild(extra);
      ">Reveal</button>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            waitMilliseconds: 0,
            noScreenshots: true,
            screenshotsDirectory: screenshotDirectory,
        });
        assert.equal(result.passed, false);
        assert.equal(result.viewports[0].base.findingsTotal, 1);
        assert.equal(result.viewports[0].statesWithNewIssues.length, 1);
        assert.equal(result.viewports[0].statesWithNewIssues[0].findingsTotal, 1);
        assert.equal(result.totalFindings, 2, formatSummary(result));
    });
});

test("detects sibling-size-mismatch for icon buttons and same-tier text buttons without false positives", async () => {
    const mismatchedIconsHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { display: flex; align-items: center; gap: 6px; padding: 8px 12px; height: 48px; box-sizing: border-box; }
      .icon-lg { width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; }
      .icon-sm { width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; }
    </style></head>
    <body>
      <header>
        <button type="button" class="icon-lg" aria-label="Toggle sidebar"><svg width="16" height="16"></svg></button>
        <button type="button" class="icon-sm" aria-label="Back"><svg width="14" height="14"></svg></button>
        <button type="button" class="icon-sm" aria-label="Forward"><svg width="14" height="14"></svg></button>
      </header>
    </body></html>`;
    await withFixture(mismatchedIconsHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            waitMilliseconds: 0,
            noScreenshots: true,
        });
        assert.equal(result.passed, false);
        assert.ok(
            result.viewports[0].base.findings.some((finding) => finding.kind === "sibling-size-mismatch"),
            formatSummary(result)
        );
    });

    const uniformIconsHtml = mismatchedIconsHtml.replaceAll("icon-sm", "icon-lg");
    await withFixture(uniformIconsHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            waitMilliseconds: 0,
            noScreenshots: true,
            strictWarnings: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const mixedHeaderHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { display: flex; align-items: center; gap: 12px; padding: 8px 16px; }
      .nav-btn { background: transparent; border: 0; height: 34px; padding: 0 8px; }
      .search-btn { background: #f4f4f5; border: 1px solid #d4d4d8; height: 36px; padding: 0 12px; }
      .cta-btn { background: #111114; color: #fff; border: 0; border-radius: 999px; height: 40px; padding: 0 18px; }
    </style></head>
    <body>
      <header>
        <button type="button" class="nav-btn">Projects</button>
        <button type="button" class="nav-btn">Open source research</button>
        <button type="button" class="search-btn">Search <kbd>Ctrl</kbd><kbd>K</kbd></button>
        <button type="button" class="cta-btn">Open Crucible</button>
      </header>
    </body></html>`;
    await withFixture(mixedHeaderHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            waitMilliseconds: 0,
            noScreenshots: true,
            strictWarnings: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const textHeightDriftHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      .bar { display: flex; align-items: center; gap: 8px; padding: 12px; }
      .short { background: #f4f4f5; border: 0; height: 32px; padding: 0 12px; }
      .tall { background: #f4f4f5; border: 0; height: 38px; padding: 0 12px; }
    </style></head>
    <body>
      <div class="bar">
        <button type="button" class="short">Save</button>
        <button type="button" class="tall">Cancel</button>
      </div>
    </body></html>`;
    await withFixture(textHeightDriftHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            waitMilliseconds: 0,
            noScreenshots: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
        assert.ok(
            result.viewports[0].base.warnings.some((warning) => warning.kind === "sibling-size-mismatch"),
            formatSummary(result)
        );
    });
});

test("isolates floating menu popovers and fullscreen backdrop buttons from background overlaps", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      .sidebar { padding: 12px; width: 220px; }
      .backdrop { position: fixed; inset: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.3); border: 0; z-index: 10; }
      .menu { position: fixed; top: 12px; left: 12px; width: 180px; background: #fff; border: 1px solid #ddd; z-index: 20; display: flex; flex-direction: column; }
      .menu button, .sidebar button { height: 34px; text-align: left; }
    </style></head>
    <body>
      <div class="sidebar">
        <button type="button">New thread</button>
      </div>
      <button type="button" class="backdrop" aria-label="Close menu"></button>
      <div class="menu" role="menu">
        <button type="button">File</button>
        <button type="button">Edit</button>
      </div>
    </body></html>`;
    await withFixture(html, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("exempts inline text links from tiny-target while flagging tiny icon buttons", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 16px; font-family: sans-serif; }
      a { font-size: 13px; line-height: 17px; color: #111; text-decoration: none; display: inline-block; }
      .tiny { width: 16px; height: 16px; padding: 0; display: inline-flex; align-items: center; justify-content: center; }
    </style></head>
    <body>
      <nav><a href="#docs">Documentation</a></nav>
      <button type="button" class="tiny" aria-label="Pin"><svg width="10" height="10"></svg></button>
    </body></html>`;
    await withFixture(html, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        const tinyWarnings = result.viewports[0].base.warnings.filter((warning) => warning.kind === "tiny-target");
        assert.equal(tinyWarnings.length, 1, formatSummary(result));
        assert.match(tinyWarnings[0].element, /Pin/);
    });
});

test("detects anti-ai-slop defects (text-collision, bad-control-wrap, contrast-check, chrome-budget, badge-pill-sprawl, action-overload)", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; font-family: sans-serif; background: #fff; color: #111; padding: 140px 16px 80px; }
      .topbar { position: fixed; top: 0; left: 0; right: 0; height: 64px; background: #fff; border-bottom: 1px solid #ddd; display: flex; align-items: center; padding: 0 12px; z-index: 10; }
      .promo { position: fixed; top: 64px; left: 0; right: 0; height: 52px; background: #111; color: #fff; display: flex; align-items: center; justify-content: center; z-index: 9; }
      .bottombar { position: fixed; bottom: 0; left: 0; right: 0; height: 64px; background: #fff; border-top: 1px solid #ddd; display: flex; align-items: center; justify-content: space-around; z-index: 10; }
      .nav-wrap { max-width: 90px; line-height: 1.2; padding: 4px; background: transparent; border: 0; }
      .collide { position: relative; height: 40px; }
      .collide p { margin: 0; font-size: 14px; font-weight: 600; width: 220px; }
      .collide span { position: absolute; top: 0; left: 48px; background: #fef3c7; padding: 2px 6px; font-size: 11px; }
      .low { color: #c8c8cc; background: #fff; font-size: 13px; }
      .pills { display: flex; gap: 6px; flex-wrap: wrap; }
      .pill { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #eef2ff; color: #3730a3; }
      .bar { display: flex; gap: 6px; margin-top: 8px; }
      .bar button { height: 32px; padding: 0 10px; }
    </style></head>
    <body>
      <header class="topbar"><button type="button" class="nav-wrap">Analytics & Reports</button></header>
      <div class="promo">Upgrade banner</div>
      <main>
        <div class="collide"><p>Monthly Revenue Growth</p><span>LIVE</span></div>
        <p class="low">Faint text that fails contrast on white.</p>
        <div class="pills">
          <span class="pill">One</span><span class="pill">Two</span><span class="pill">Three</span>
          <span class="pill">Four</span><span class="pill">Five</span><span class="pill">Six</span>
        </div>
        <div class="bar" role="toolbar">
          <button type="button">A</button><button type="button">B</button><button type="button">C</button>
          <button type="button">D</button><button type="button">E</button><button type="button">F</button>
          <button type="button">G</button><button type="button">H</button>
        </div>
      </main>
      <div class="bottombar"><span>Home</span><span>Stats</span></div>
    </body></html>`;
    await withFixture(html, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(result.passed, false);
        const findingKinds = new Set(result.viewports[0].base.findings.map((finding) => finding.kind));
        const warningKinds = new Set(result.viewports[0].base.warnings.map((warning) => warning.kind));
        assert.ok(findingKinds.has("text-collision"), formatSummary(result));
        assert.ok(findingKinds.has("bad-control-wrap"), formatSummary(result));
        assert.ok(findingKinds.has("contrast-check"), formatSummary(result));
        assert.ok(warningKinds.has("chrome-budget"), formatSummary(result));
        assert.ok(warningKinds.has("badge-pill-sprawl"), formatSummary(result));
        assert.ok(warningKinds.has("action-overload"), formatSummary(result));
    });

    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; color: #18181b; background: #fff; }
      header { padding: 12px 16px; border-bottom: 1px solid #e4e4e7; display: flex; gap: 12px; }
      header button { height: 34px; padding: 0 12px; white-space: nowrap; background: transparent; border: 0; }
      main { padding: 16px; }
      .pills { display: flex; gap: 6px; }
      .pill { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #f4f4f5; color: #18181b; }
    </style></head>
    <body>
      <header><button type="button">Overview</button><button type="button">Reports</button></header>
      <main>
        <h1>Clean Dashboard</h1>
        <p>Readable high-contrast copy with restrained layout.</p>
        <div class="pills"><span class="pill">v1.0</span><span class="pill">Stable</span></div>
      </main>
    </body></html>`;
    await withFixture(cleanHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            strictWarnings: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("detects round-2 UI/UX and AI frontend failure detectors with clean negative baseline", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 16px; font-family: system-ui, sans-serif; color: #18181b; background: #f4f4f5; }
      h1 { font-size: 14px; margin: 0 0 8px; }
      p.body-lead { font-size: 14px; width: 1120px; max-width: 100%; }
      p.micro { font-size: 9px; margin: 4px 0; }
      .grid-card { display: grid; width: 280px; border: 1px solid #d4d4d8; padding: 12px; background: #fff; }
      .grid-card pre { margin: 0; width: 420px; background: #18181b; color: #f4f4f5; padding: 8px; }
      .card-lvl { border: 1px solid #d4d4d8; border-radius: 10px; padding: 12px; background: #fff; margin-top: 12px; }
      .tiny-cluster { display: flex; gap: 2px; margin-top: 10px; }
      .tiny-cluster button { width: 18px; height: 18px; padding: 0; }
      .stretched { width: 180px; height: 180px; object-fit: fill; display: block; margin-top: 10px; }
      .no-alt { width: 64px; height: 64px; display: block; margin-top: 10px; }
    </style></head>
    <body>
      <h1>Weak Heading Same Size As Body</h1>
      <p class="body-lead">This is a very long body paragraph intended to exceed sixty five characters worth of line width on desktop screens so readers lose their place while scanning horizontally across the page from left edge to right edge.</p>
      <p class="micro">Tiny unreadable caption text below ten pixels.</p>
      <p>Total revenue: [object Object] | Updated: Invalid Date</p>
      <div class="grid-card"><pre>const veryLongCommand = "blows-out-grid";</pre></div>
      <div style="margin-top:12px;display:flex;gap:8px;">
        <input type="text" />
        <input type="email" placeholder="Enter your email" />
      </div>
      <div class="tiny-cluster">
        <button type="button" aria-label="Pin">•</button>
        <button type="button" aria-label="Star">★</button>
      </div>
      <div class="card-lvl"><div class="card-lvl"><div class="card-lvl"><p style="margin:0;">Three levels deep.</p></div></div></div>
      <img id="raster-stretch" class="stretched" alt="Stretched chart" />
      <img id="raster-no-alt" class="no-alt" />
      <script>
        const canvas = document.createElement("canvas");
        canvas.width = 400;
        canvas.height = 100;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#3b82f6";
        ctx.fillRect(0, 0, 400, 100);
        const dataUrl = canvas.toDataURL("image/png");
        document.getElementById("raster-stretch").src = dataUrl;
        document.getElementById("raster-no-alt").src = dataUrl;
      </script>
    </body></html>`;
    await withFixture(html, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            waitMilliseconds: 100,
        });
        assert.equal(result.passed, false);
        const findingKinds = new Set(result.viewports[0].base.findings.map((finding) => finding.kind));
        const warningKinds = new Set(result.viewports[0].base.warnings.map((warning) => warning.kind));
        assert.ok(findingKinds.has("placeholder-copy"), formatSummary(result));
        assert.ok(findingKinds.has("distorted-image"), formatSummary(result));
        assert.ok(findingKinds.has("grid-blowout"), formatSummary(result));
        assert.ok(findingKinds.has("unlabeled-input"), formatSummary(result));
        assert.ok(warningKinds.has("unlabeled-input"), formatSummary(result));
        assert.ok(warningKinds.has("crowded-targets"), formatSummary(result));
        assert.ok(warningKinds.has("nested-card-depth"), formatSummary(result));
        assert.ok(warningKinds.has("weak-hierarchy"), formatSummary(result));
        assert.ok(warningKinds.has("missing-alt-text"), formatSummary(result));
    });

    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #18181b; background: #fff; }
      h1 { font-size: 28px; margin: 0 0 8px; }
      p { font-size: 16px; max-width: 60ch; }
      .grid-safe { display: grid; width: 280px; border: 1px solid #d4d4d8; padding: 12px; overflow-x: auto; }
      .grid-safe pre { margin: 0; width: 420px; }
      .img-cover { width: 120px; height: 120px; object-fit: cover; display: block; margin-top: 12px; }
    </style></head>
    <body>
      <h1>Clean Form & Typography</h1>
      <p>Readable body text inside a comfortable column width. Code examples mention <code>undefined</code> and <code>NaN</code> safely.</p>
      <label for="email-field">Email</label>
      <input id="email-field" type="email" />
      <div class="grid-safe"><pre>safe scrollable code block</pre></div>
      <img id="cover-img" class="img-cover" alt="" />
      <script>
        const canvas = document.createElement("canvas");
        canvas.width = 400;
        canvas.height = 100;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#18181b";
        ctx.fillRect(0, 0, 400, 100);
        document.getElementById("cover-img").src = canvas.toDataURL("image/png");
      </script>
    </body></html>`;
    await withFixture(cleanHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            strictWarnings: true,
            waitMilliseconds: 100,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("detects asymmetric-sibling-alignment in sidebar columns and ignores uniform or indented trees", async () => {
    const driftHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; font-family: system-ui, sans-serif; display: flex; }
      aside { width: 272px; height: 100vh; display: flex; flex-direction: column; padding: 12px; border-right: 1px solid #e4e4e7; }
      .scroll-wrap { flex: 1; padding-right: 2px; }
      aside button { width: 100%; height: 34px; text-align: left; border: 1px solid #d4d4d8; background: #fff; border-radius: 6px; padding: 0 10px; }
      .footer { margin-top: auto; }
    </style></head>
    <body>
      <aside>
        <div class="scroll-wrap"><button type="button">+ New thread</button></div>
        <div class="footer"><button type="button">Settings</button></div>
      </aside>
      <main style="padding:20px;"><h1>Main</h1></main>
    </body></html>`;
    await withFixture(driftHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(result.passed, false);
        assert.ok(
            result.viewports[0].base.findings.some((finding) => finding.kind === "asymmetric-sibling-alignment"),
            formatSummary(result)
        );
    });

    const uniformHtml = driftHtml.replace("padding-right: 2px;", "padding-right: 0;");
    await withFixture(uniformHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            strictWarnings: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const indentedTreeHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; font-family: system-ui, sans-serif; display: flex; }
      aside { width: 272px; height: 100vh; display: flex; flex-direction: column; padding: 12px; gap: 6px; border-right: 1px solid #e4e4e7; }
      aside button { width: 100%; height: 34px; text-align: left; border: 1px solid #d4d4d8; background: #fff; border-radius: 6px; padding: 0 10px; }
      .nested { padding-left: 16px; }
    </style></head>
    <body>
      <aside>
        <button type="button">Workspace</button>
        <div class="nested"><button type="button">Nested item</button></div>
      </aside>
      <main style="padding:20px;"><h1>Main</h1></main>
    </body></html>`;
    await withFixture(indentedTreeHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            strictWarnings: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("applies ignoreRules and ignoreUrls filters and runs batches on one shared browser", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      button { width: 32px; height: 32px; }
    </style></head>
    <body>
      <button type="button"></button>
      <img src="/ignored-asset.png" alt="Missing asset" />
    </body></html>`;
    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; padding: 16px; font-family: sans-serif; }</style></head>
    <body><h1>Clean</h1><p>No defects here.</p></body></html>`;

    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-batch-"));
    const brokenFile = path.join(directory, "broken.html");
    const cleanFile = path.join(directory, "clean.html");
    fs.writeFileSync(brokenFile, brokenHtml, "utf8");
    fs.writeFileSync(cleanFile, cleanHtml, "utf8");
    try {
        const filteredResult = await runWithSharedBrowser({
            file: brokenFile,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            waitMilliseconds: 80,
            ignoreRules: ["unlabeled-control", "broken-image"],
            ignoreUrls: ["ignored-asset.png"],
        });
        assert.equal(filteredResult.passed, true, formatSummary(filteredResult));
        assert.equal(filteredResult.totalFindings, 0);

        const batchResult = await runProbeBatch(
            [{ file: cleanFile }, { file: brokenFile }],
            {
                browser: sharedBrowser,
                viewports: [VIEWPORT_PRESETS.desktop],
                crawl: false,
                noScreenshots: true,
            }
        );
        assert.equal(batchResult.targets.length, 2);
        assert.equal(batchResult.targets[0].passed, true);
        assert.equal(batchResult.targets[1].passed, false);
        assert.equal(batchResult.passed, false);
        assert.ok(batchResult.totalFindings >= 1);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test("captures both numbered overview and cropped PNG for localized failures", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; }
      header { display: flex; align-items: center; gap: 6px; padding: 12px 16px; }
      .lg { width: 28px; height: 28px; }
      .sm { width: 24px; height: 24px; }
      main { padding: 40px 16px; }
    </style></head>
    <body>
      <header>
        <button type="button" class="lg" aria-label="Toggle"><svg width="16" height="16"></svg></button>
        <button type="button" class="sm" aria-label="Back"><svg width="14" height="14"></svg></button>
      </header>
      <main><h1>Localized mismatch</h1><p>Plenty of empty viewport space below.</p></main>
    </body></html>`;
    await withFixture(html, async (filePath, screenshotDirectory) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            screenshotsDirectory: screenshotDirectory,
        });
        assert.equal(result.passed, false);
        const base = result.viewports[0].base;
        assert.ok(base.screenshot && fs.existsSync(base.screenshot));
        assert.ok(base.screenshotCrop && fs.existsSync(base.screenshotCrop));
        assert.ok(fs.statSync(base.screenshotCrop).size > 0);
        assert.ok(base.findings[0].selector, "expected CSS selector on finding");
    });
});

test("daemon starts, probes a fixture cleanly, reports status, and stops without stale state", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; padding: 16px; font-family: sans-serif; }</style></head>
    <body><h1>Daemon check</h1><p>Served via persistent warm browser.</p></body></html>`;
    const previousStatePath = process.env.LOUPE_DAEMON_STATE_PATH;
    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-daemon-test-"));
    process.env.LOUPE_DAEMON_STATE_PATH = path.join(tempDirectory, "daemon.json");
    try {
        await withFixture(html, async (filePath) => {
            const started = await startDaemon();
            assert.equal(started.running, true);
            const status = await getDaemonStatus();
            assert.equal(status.running, true);
            const probeResult = await runViaDaemon({
                file: filePath,
                viewports: [VIEWPORT_PRESETS.desktop],
                crawl: false,
                noScreenshots: true,
            });
            assert.equal(probeResult.passed, true);
            const stopped = await stopDaemon();
            assert.equal(stopped.stopped, true);
            assert.equal(fs.existsSync(getDaemonStatePath()), false);
        });
    } finally {
        await stopDaemon().catch(() => {});
        if (previousStatePath === undefined) {
            delete process.env.LOUPE_DAEMON_STATE_PATH;
        } else {
            process.env.LOUPE_DAEMON_STATE_PATH = previousStatePath;
        }
        fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
});

test("focus-trap detects escaped Tab on aria-modal div, passes native dialog, and ignores non-modal banner", async () => {
    const escapedHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 20px; font-family: sans-serif; }
      button { height: 34px; padding: 0 12px; }
      .backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; }
      .backdrop[hidden] { display: none; }
      .dialog { background: #fff; padding: 20px; width: 260px; }
    </style></head>
    <body>
      <button type="button" id="open" aria-expanded="false">Open</button>
      <a href="#bg">Outside</a>
      <div id="bg"></div>
      <div class="backdrop" id="modal" hidden>
        <div role="dialog" aria-modal="true" class="dialog">
          <button type="button" id="close">Close</button>
        </div>
      </div>
      <script>
        const open = document.getElementById("open");
        const modal = document.getElementById("modal");
        const close = document.getElementById("close");
        open.addEventListener("click", () => { modal.hidden = false; open.setAttribute("aria-expanded", "true"); close.focus(); });
        close.addEventListener("click", () => { modal.hidden = true; open.setAttribute("aria-expanded", "false"); });
        document.addEventListener("keydown", (event) => {
          if (event.key === "Escape") { modal.hidden = true; open.setAttribute("aria-expanded", "false"); }
        });
      </script>
    </body></html>`;
    await withFixture(escapedHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            noScreenshots: true,
        });
        assert.equal(result.passed, false);
        const stateFindings = result.viewports[0].statesWithNewIssues.flatMap((state) => state.findings || []);
        assert.ok(stateFindings.some((finding) => finding.kind === "focus-trap"), formatSummary(result));
    });

    const nativeHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; padding: 20px; font-family: sans-serif; } button { height: 34px; padding: 0 12px; }</style></head>
    <body>
      <button type="button" id="open" aria-expanded="false">Open</button>
      <a href="#bg">Outside</a>
      <div id="bg"></div>
      <dialog id="modal"><button type="button" id="close">Close</button></dialog>
      <script>
        const open = document.getElementById("open");
        const modal = document.getElementById("modal");
        open.addEventListener("click", () => { modal.showModal(); open.setAttribute("aria-expanded", "true"); });
        document.getElementById("close").addEventListener("click", () => modal.close());
        modal.addEventListener("close", () => open.setAttribute("aria-expanded", "false"));
      </script>
    </body></html>`;
    await withFixture(nativeHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            noScreenshots: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });

    const bannerHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; padding: 20px; font-family: sans-serif; } .banner { margin-top: 12px; border: 1px solid #ddd; padding: 12px; }</style></head>
    <body>
      <button type="button" id="open" aria-expanded="false">Notice</button>
      <a href="#bg">Outside</a>
      <div id="bg"></div>
      <div class="banner" id="banner" role="dialog" hidden><button type="button" id="close">Ok</button></div>
      <script>
        const open = document.getElementById("open");
        const banner = document.getElementById("banner");
        open.addEventListener("click", () => { banner.hidden = false; open.setAttribute("aria-expanded", "true"); });
        document.getElementById("close").addEventListener("click", () => { banner.hidden = true; open.setAttribute("aria-expanded", "false"); });
        document.addEventListener("keydown", (event) => {
          if (event.key === "Escape") { banner.hidden = true; open.setAttribute("aria-expanded", "false"); }
        });
      </script>
    </body></html>`;
    await withFixture(bannerHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 2,
            noScreenshots: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("focus-visible warns on suppressed outline and allows default, box-shadow ring, and focus-within", async () => {
    const suppressedHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 20px; font-family: sans-serif; }
      *:focus, *:focus-visible { outline: none; box-shadow: none; }
      button { height: 34px; padding: 0 12px; }
    </style></head>
    <body><h1>Test</h1><button type="button">Silent</button></body></html>`;
    await withFixture(suppressedHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.ok(
            result.viewports[0].base.warnings.some((warning) => warning.kind === "focus-visible"),
            formatSummary(result)
        );
    });

    const ringHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 20px; font-family: sans-serif; }
      button { height: 34px; padding: 0 12px; }
      button:focus-visible { outline: none; box-shadow: 0 0 0 3px #2563eb; }
      .wrap { display: inline-block; padding: 4px; border: 1px solid transparent; }
      .wrap:focus-within { border-color: #2563eb; }
      .wrap a { outline: none; }
    </style></head>
    <body>
      <h1>Rings</h1>
      <button type="button">Shadow ring</button>
      <div class="wrap"><a href="#x">Focus within</a></div>
      <div id="x"></div>
    </body></html>`;
    await withFixture(ringHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            strictWarnings: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("stress mode catches wrapping regressions without placeholder-copy false positives", async () => {
    const tightHeaderHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: system-ui, sans-serif; }
      header { display: flex; padding: 10px 16px; border-bottom: 1px solid #e4e4e7; }
      header button { max-width: 112px; line-height: 1.2; padding: 6px 10px; }
    </style></head>
    <body><header><button type="button">Save Changes</button></header></body></html>`;
    await withFixture(tightHeaderHtml, async (filePath) => {
        const normal = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(normal.passed, true, formatSummary(normal));

        const stressed = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            stress: true,
            noScreenshots: true,
        });
        assert.equal(stressed.passed, false);
        assert.equal(stressed.stress, true);
        const kinds = new Set(stressed.viewports[0].base.findings.map((finding) => finding.kind));
        assert.ok(kinds.has("bad-control-wrap"), formatSummary(stressed));
        assert.equal(kinds.has("placeholder-copy"), false);
    });
});

test("deadControls ignores class-swap tabs and static canvas updates but catches dead button beside animating canvas", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 20px; font-family: sans-serif; }
      button { height: 34px; padding: 0 12px; margin-right: 6px; }
      .bg-on { background: #111; color: #fff; }
      canvas { display: block; margin-top: 12px; border: 1px solid #ddd; }
    </style></head>
    <body>
      <div class="tabs">
        <button type="button" id="tab-a" class="bg-on">Alpha</button>
        <button type="button" id="tab-b">Beta</button>
        <button type="button" id="canvas-btn">Paint</button>
        <button type="button" id="dead-btn">Dead</button>
      </div>
      <canvas id="static-canvas" width="160" height="80"></canvas>
      <canvas id="anim-canvas" width="160" height="80"></canvas>
      <script>
        const tabA = document.getElementById("tab-a");
        const tabB = document.getElementById("tab-b");
        tabB.addEventListener("click", () => { tabA.classList.remove("bg-on"); tabB.classList.add("bg-on"); });
        const staticCtx = document.getElementById("static-canvas").getContext("2d");
        staticCtx.fillStyle = "#18181b";
        staticCtx.fillRect(0, 0, 160, 80);
        document.getElementById("canvas-btn").addEventListener("click", () => {
          staticCtx.fillStyle = "#2563eb";
          staticCtx.fillRect(0, 0, 160, 80);
        });
        const animCtx = document.getElementById("anim-canvas").getContext("2d");
        let tick = 0;
        const loop = () => {
          tick = (tick + 17) % 255;
          animCtx.fillStyle = "rgb(" + tick + ", 40, 80)";
          animCtx.fillRect(0, 0, 160, 80);
          requestAnimationFrame(loop);
        };
        requestAnimationFrame(loop);
      </script>
    </body></html>`;
    await withFixture(html, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: true,
            maxStates: 6,
            noScreenshots: true,
        });
        const dead = result.viewports[0].deadControls;
        assert.equal(dead.includes("Beta"), false, formatSummary(result));
        assert.equal(dead.includes("Paint"), false, formatSummary(result));
        assert.equal(dead.includes("Dead"), true, formatSummary(result));
    });
});

test("saveBaselinePath and baselinePath diff regressions end-to-end and over daemon", async () => {
    const baseHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: sans-serif; padding-top: 48px; }
      header { position: fixed; top: 0; left: 0; right: 0; height: 48px; background: #fff; border-bottom: 1px solid #ddd; display: flex; align-items: center; padding: 0 12px; gap: 6px; }
      button { height: 32px; padding: 0 10px; }
    </style></head>
    <body>
      <header><button type="button">Home</button><button type="button" aria-label=""></button></header>
      <main><h1>Baseline</h1></main>
    </body></html>`;
    const regressedHtml = baseHtml
        .replace("height: 48px;", "height: 96px;")
        .replace("<button type=\"button\">Home</button>", "<button type=\"button\">1</button><button type=\"button\">2</button><button type=\"button\">3</button><button type=\"button\">4</button><button type=\"button\">5</button><button type=\"button\">6</button>");

    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-baseline-e2e-"));
    const previousStatePath = process.env.LOUPE_DAEMON_STATE_PATH;
    process.env.LOUPE_DAEMON_STATE_PATH = path.join(tempDirectory, "daemon.json");
    const baseFile = path.join(tempDirectory, "base.html");
    const regressedFile = path.join(tempDirectory, "regressed.html");
    const baselineJson = path.join(tempDirectory, "baseline.json");
    fs.writeFileSync(baseFile, baseHtml, "utf8");
    fs.writeFileSync(regressedFile, regressedHtml, "utf8");

    try {
        const saved = await runWithSharedBrowser({
            file: baseFile,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            saveBaselinePath: baselineJson,
        });
        assert.equal(saved.passed, false);
        assert.equal(fs.existsSync(baselineJson), true);

        const unchanged = await runViaDaemon({
            file: baseFile,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            baselinePath: baselineJson,
        });
        assert.equal(unchanged.passed, true, formatSummary(unchanged));
        assert.equal(unchanged.baseline.unchangedFindingsCount, 1);
        assert.equal(unchanged.baseline.regressed, false);

        const regressed = await runWithSharedBrowser({
            file: regressedFile,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            baselinePath: baselineJson,
        });
        assert.equal(regressed.passed, false);
        assert.equal(regressed.baseline.regressed, true);
        assert.ok(regressed.baseline.bloatCount >= 2, formatSummary(regressed));
    } finally {
        await stopDaemon().catch(() => {});
        if (previousStatePath === undefined) {
            delete process.env.LOUPE_DAEMON_STATE_PATH;
        } else {
            process.env.LOUPE_DAEMON_STATE_PATH = previousStatePath;
        }
        fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
});

test("extracts normalized dev-mode file:line source locations across Astro, React 18/19, Vue, and Svelte", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 16px; display: flex; gap: 12px; }
      button { width: 32px; height: 32px; }
    </style></head>
    <body>
      <button id="astro-btn" type="button" data-astro-source-file="D:\\workspace\\project\\src\\components\\AstroBar.astro" data-astro-source-loc="19:5"></button>
      <button id="react18-btn" type="button"></button>
      <button id="react19-btn" type="button"></button>
      <button id="vue-btn" type="button"></button>
      <button id="svelte-btn" type="button"></button>
      <script>
        document.getElementById("react18-btn").__reactFiber$test = {
          _debugSource: { fileName: "/Users/user/app/src/ui/ReactBtn.tsx", lineNumber: 42 },
          return: null
        };
        document.getElementById("react19-btn").__reactFiber$test = {
          _debugStack: { stack: "Error\\n    at React19 (http://localhost:5173/src/ui/React19.tsx?t=123:77:9)" },
          return: null
        };
        document.getElementById("vue-btn").__vueParentComponent = {
          type: { __file: "/home/alice/web/src/components/VueCard.vue" },
          parent: null
        };
        document.getElementById("svelte-btn").__svelte_meta = {
          loc: { file: "src/routes/SvelteBtn.svelte", line: 10, column: 2 }
        };
      </script>
    </body></html>`;
    await withFixture(html, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        const sources = new Map(
            result.viewports[0].base.findings
                .filter((finding) => finding.kind === "unlabeled-control")
                .map((finding) => [finding.element, finding.source])
        );
        assert.equal(sources.get("button#astro-btn"), "src/components/AstroBar.astro:19");
        assert.equal(sources.get("button#react18-btn"), "src/ui/ReactBtn.tsx:42");
        assert.equal(sources.get("button#react19-btn"), "src/ui/React19.tsx:77");
        assert.equal(sources.get("button#vue-btn"), "src/components/VueCard.vue");
        assert.equal(sources.get("button#svelte-btn"), "src/routes/SvelteBtn.svelte:11");

        const agentOutput = formatAgentSummary(result);
        assert.match(agentOutput, /src\/ui\/ReactBtn\.tsx:42/);
        assert.doesNotMatch(agentOutput, /Users\/user|home\/alice/);
    });
});

test("loupe mcp serves JSON-RPC tools over stdio using warm daemon and exits cleanly on stdin close", async () => {
    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-mcp-e2e-"));
    const statePath = path.join(tempDirectory, "daemon.json");
    const htmlPath = path.join(tempDirectory, "page.html");
    const baselinePath = path.join(tempDirectory, "baseline.json");
    fs.writeFileSync(
        htmlPath,
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><h1>MCP Check</h1><p>Clean page served through daemon.</p></body></html>`,
        "utf8"
    );
    const binPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "loupe.mjs");
    const child = spawn(process.execPath, [binPath, "mcp"], {
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, LOUPE_DAEMON_STATE_PATH: statePath },
    });

    const responses = [];
    const waiters = new Map();
    const reader = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    reader.on("line", (line) => {
        const parsed = JSON.parse(line);
        responses.push(parsed);
        const resolver = waiters.get(parsed.id);
        if (resolver) {
            waiters.delete(parsed.id);
            resolver(parsed);
        }
    });

    const sendRpc = (payload) => {
        child.stdin.write(JSON.stringify(payload) + "\n");
        if (payload.id === undefined) {
            return Promise.resolve(null);
        }
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`MCP response timeout for id=${payload.id}`)), 30000);
            waiters.set(payload.id, (message) => {
                clearTimeout(timer);
                resolve(message);
            });
        });
    };

    try {
        const initResponse = await sendRpc({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: { protocolVersion: "2024-11-05" },
        });
        assert.equal(initResponse.result.serverInfo.name, "loupe");

        await sendRpc({ jsonrpc: "2.0", method: "notifications/initialized" });

        const listResponse = await sendRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
        assert.equal(listResponse.result.tools.length, 8);

        const probeResponse = await sendRpc({
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: {
                name: "probe_ui",
                arguments: {
                    file: htmlPath,
                    viewports: ["desktop"],
                    crawl: false,
                    noScreenshots: true,
                    saveBaselinePath: baselinePath,
                    useDaemon: true,
                },
            },
        });
        assert.equal(probeResponse.result.isError, false);
        assert.match(probeResponse.result.content[0].text, /loupe PASS/);
        assert.equal(fs.existsSync(baselinePath), true);

        const diffResponse = await sendRpc({
            jsonrpc: "2.0",
            id: 4,
            method: "tools/call",
            params: {
                name: "diff_ui_baseline",
                arguments: {
                    file: htmlPath,
                    baselinePath,
                    viewports: ["desktop"],
                    crawl: false,
                    noScreenshots: true,
                    useDaemon: true,
                },
            },
        });
        assert.equal(diffResponse.result.isError, false);
        assert.match(diffResponse.result.content[0].text, /baseline: OK/);

        const stopResponse = await sendRpc({
            jsonrpc: "2.0",
            id: 5,
            method: "tools/call",
            params: { name: "loupe_daemon", arguments: { action: "stop" } },
        });
        assert.equal(stopResponse.result.isError, false);
        assert.match(stopResponse.result.content[0].text, /"stopped":true/);
        assert.equal(responses.length, 5);

        const exitCode = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                child.kill();
                reject(new Error("loupe mcp did not exit after stdin close"));
            }, 5000);
            child.once("exit", (code) => {
                clearTimeout(timer);
                resolve(code);
            });
            child.stdin.end();
        });
        assert.equal(exitCode, 0);
    } finally {
        reader.close();
        if (!child.killed && child.exitCode === null) {
            child.kill();
        }
        const prevState = process.env.LOUPE_DAEMON_STATE_PATH;
        process.env.LOUPE_DAEMON_STATE_PATH = statePath;
        await stopDaemon().catch(() => {});
        if (prevState === undefined) {
            delete process.env.LOUPE_DAEMON_STATE_PATH;
        } else {
            process.env.LOUPE_DAEMON_STATE_PATH = prevState;
        }
        fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
});

test("ignores asymmetric-sibling-alignment drift caused by CSS transform scale on animated cards", async () => {
    const scaledHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; font-family: system-ui, sans-serif; padding: 16px; }
      section { width: 320px; display: flex; flex-direction: column; gap: 16px; }
      .card { padding: 16px; background: #f4f4f5; border-radius: 12px; }
      .card.scaled { transform: translateY(20px) scale(0.985); }
      .card a { display: block; width: 100%; height: 40px; line-height: 40px; text-align: center; background: #111114; color: #fff; text-decoration: none; border-radius: 999px; }
    </style></head>
    <body>
      <section>
        <div class="card"><a href="#one">Open showcase</a></div>
        <div class="card scaled"><a href="#two">Open benchmark</a></div>
      </section>
      <div id="one"></div>
      <div id="two"></div>
    </body></html>`;
    await withFixture(scaledHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.mobile],
            crawl: false,
            noScreenshots: true,
            strictWarnings: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });
});

test("backdrop-gap catches capped wrappers and object-fit: contain media while ignoring full-bleed, rounded cards, and blur orbs", async () => {
    const cappedHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; background: #111114; color: #fff; font-family: system-ui, sans-serif; }
      .cp-hero-backdrop {
        position: absolute; top: 0; left: 50%; transform: translateX(-50%);
        width: min(1680px, 100vw); height: 760px; pointer-events: none; z-index: 0;
        background: linear-gradient(135deg, #1b243a, #3b261b);
      }
      main { position: relative; z-index: 1; padding: 120px 24px; text-align: center; }
    </style></head>
    <body>
      <div class="cp-hero-backdrop" aria-hidden="true"></div>
      <main><h1>Wide desktop hero</h1></main>
    </body></html>`;
    await withFixture(cappedHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS["desktop-xl"]],
            crawl: false,
            noScreenshots: true,
        });
        const findings = result.viewports[0].base.findings.filter((item) => item.kind === "backdrop-gap");
        assert.equal(findings.length, 1, formatSummary(result));
        assert.match(findings[0].message, /120px left \/ 120px right gap/);
    });

    const containDataUri =
        "data:image/svg+xml," +
        encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#234"/></svg>');
    const containHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; background: #111114; color: #fff; font-family: system-ui, sans-serif; }
      .hero-bg { position: absolute; inset: 0 0 auto 0; width: 100%; height: 600px; pointer-events: none; z-index: 0; }
      .hero-bg img { display: block; width: 100%; height: 100%; object-fit: contain; }
      main { position: relative; z-index: 1; padding: 120px 24px; text-align: center; }
    </style></head>
    <body>
      <div class="hero-bg" aria-hidden="true"><img src="${containDataUri}" alt="" /></div>
      <main><h1>Letterboxed backdrop image</h1></main>
    </body></html>`;
    await withFixture(containHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS["desktop-xl"]],
            crawl: false,
            noScreenshots: true,
        });
        const findings = result.viewports[0].base.findings.filter((item) => item.kind === "backdrop-gap");
        assert.equal(findings.length, 1, formatSummary(result));
        assert.match(findings[0].message, /object-fit: contain/);
    });

    const cleanFullBleedHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; background: #111114; color: #fff; font-family: system-ui, sans-serif; }
      .cp-hero-backdrop { position: absolute; inset: 0 0 auto 0; width: 100%; height: 760px; pointer-events: none; z-index: 0; overflow: hidden; }
      .cp-hero-backdrop img { display: block; width: 100%; height: 100%; object-fit: cover; }
      .glow-orb { position: absolute; top: 80px; left: 50%; transform: translateX(-50%); width: 1100px; height: 420px; background: radial-gradient(#345, transparent); filter: blur(60px); pointer-events: none; z-index: 0; }
      .decor-card { position: absolute; top: 120px; left: 50%; transform: translateX(-50%); width: 1100px; height: 320px; border-radius: 16px; background: #1f1f24; pointer-events: none; z-index: 0; }
      main { position: relative; z-index: 1; padding: 120px 24px; text-align: center; }
    </style></head>
    <body>
      <div class="cp-hero-backdrop" aria-hidden="true"><img src="${containDataUri}" alt="" /></div>
      <div class="glow-orb" aria-hidden="true"></div>
      <div class="decor-card" aria-hidden="true"></div>
      <main><h1>Clean full-bleed hero</h1></main>
    </body></html>`;
    await withFixture(cleanFullBleedHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS["desktop-xl"]],
            crawl: false,
            noScreenshots: true,
        });
        const findings = result.viewports[0].base.findings.filter((item) => item.kind === "backdrop-gap");
        assert.equal(findings.length, 0, formatSummary(result));
    });
});

test("cramped-spacing catches tight bordered containers, squeezed pills, and cramped heading rows while ignoring clean spacing", async () => {
    const crampedCardHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 24px; background: #fff; color: #111; font-family: system-ui, sans-serif; }
      .tight-box { width: 320px; padding: 2px 4px; border: 1px solid #d4d4d8; border-radius: 12px; background: #fff; font-size: 14px; line-height: 1.4; }
    </style></head>
    <body>
      <div class="tight-box">npm install @codepawlhq/crucible --save-exact</div>
    </body></html>`;
    await withFixture(crampedCardHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        const findings = result.viewports[0].base.findings.filter((item) => item.kind === "cramped-spacing");
        assert.ok(findings.length >= 1, formatSummary(result));
    });

    const crampedPillHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 24px; background: #fff; color: #111; font-family: system-ui, sans-serif; }
      .tight-pill { display: inline-flex; align-items: center; padding: 1px 3px; border: 1px solid #333; border-radius: 999px; background: #fff; font-size: 14px; line-height: 1.2; }
    </style></head>
    <body>
      <button type="button" class="tight-pill">pnpm</button>
    </body></html>`;
    await withFixture(crampedPillHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        const hits = [
            ...result.viewports[0].base.findings.filter((item) => item.kind === "cramped-spacing"),
            ...result.viewports[0].base.warnings.filter((item) => item.kind === "cramped-spacing"),
        ];
        assert.ok(hits.length >= 1, formatSummary(result));
    });

    const crampedHeadingRowHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 24px; background: #fff; color: #111; font-family: system-ui, sans-serif; }
      .head-row { display: flex; align-items: center; gap: 2px; }
      h3 { margin: 0; font-size: 18px; }
      .group { display: flex; gap: 8px; }
      .group button { padding: 8px 14px; border: 1px solid #333; border-radius: 999px; background: #fff; }
    </style></head>
    <body>
      <div class="head-row">
        <h3>JavaScript SDK</h3>
        <div class="group"><button type="button">npm</button><button type="button">pnpm</button></div>
      </div>
    </body></html>`;
    await withFixture(crampedHeadingRowHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        const warnings = result.viewports[0].base.warnings.filter((item) => item.kind === "cramped-spacing");
        assert.ok(warnings.length >= 1, formatSummary(result));
    });

    const coverSvg =
        "data:image/svg+xml," +
        encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#18181b"/></svg>');
    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 32px; background: #f4f4f5; color: #111; font-family: system-ui, sans-serif; }
      .card { width: 420px; border: 1px solid #d4d4d8; border-radius: 12px; background: #fff; overflow: hidden; margin-bottom: 24px; }
      .card img { display: block; width: 100%; height: 180px; object-fit: cover; }
      .card-body { padding: 24px; }
      .card-body h3 { margin: 0 0 8px; }
      .card-body p { margin: 0 0 16px; color: #52525b; }
      .pill { display: inline-flex; align-items: center; min-height: 36px; padding: 8px 16px; border: 1px solid #333; border-radius: 999px; background: #181818; color: #fff; font-size: 14px; }
      .command { display: flex; align-items: stretch; width: 480px; border-radius: 12px; background: #17171c; color: #f4f4f6; overflow: hidden; }
      .command code { flex: 1; padding: 16px 18px; font: 500 13px/1.6 ui-monospace, monospace; color: #f4f4f6; }
      .copy { width: 48px; border: 0; background: transparent; color: #f4f4f6; }
    </style></head>
    <body>
      <div class="card">
        <img src="${coverSvg}" alt="Cover" />
        <div class="card-body">
          <h3>Comfortable card</h3>
          <p>Plenty of breathing room between text and every container border.</p>
          <button type="button" class="pill">Open showcase</button>
        </div>
      </div>
      <div class="command">
        <code>npm install @codepawlhq/crucible</code>
        <button type="button" class="copy" aria-label="Copy command">C</button>
      </div>
    </body></html>`;
    await withFixture(cleanHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        const hits = [
            ...result.viewports[0].base.findings.filter((item) => item.kind === "cramped-spacing"),
            ...result.viewports[0].base.warnings.filter((item) => item.kind === "cramped-spacing"),
        ];
        assert.equal(hits.length, 0, formatSummary(result));
    });
});

test("slop-copy warning is opt-in, enabled by landing preset, skips code, and respects ignoreRules", async () => {
    const sloppyHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111; background: #fff; }</style></head>
    <body>
      <h1>Elevate your workflow today</h1>
      <p>Everything you need to build faster in one place.</p>
      <pre><code>Elevate your workflow inside code should be ignored.</code></pre>
    </body></html>`;

    await withFixture(sloppyHtml, async (filePath) => {
        const defaultResult = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(
            defaultResult.viewports[0].base.warnings.filter((item) => item.kind === "slop-copy").length,
            0
        );

        const landingResult = await runWithSharedBrowser({
            file: filePath,
            preset: "landing",
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(landingResult.passed, true, formatSummary(landingResult));
        const slopWarnings = landingResult.viewports[0].base.warnings.filter((item) => item.kind === "slop-copy");
        assert.equal(slopWarnings.length, 2, formatSummary(landingResult));

        const ignoredResult = await runWithSharedBrowser({
            file: filePath,
            slopCopy: true,
            ignoreRules: ["slop-copy"],
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(
            ignoredResult.viewports[0].base.warnings.filter((item) => item.kind === "slop-copy").length,
            0
        );

        const strictResult = await runWithSharedBrowser({
            file: filePath,
            slopCopy: true,
            strictWarnings: true,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(strictResult.passed, false);
    });

    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111; background: #fff; }</style></head>
    <body>
      <h1>Pack 3D UVs in 331 KB of WASM</h1>
      <p>Run Foil in your browser with zero flips and deterministic output.</p>
    </body></html>`;

    await withFixture(cleanHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            slopCopy: true,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(result.viewports[0].base.warnings.filter((item) => item.kind === "slop-copy").length, 0);
    });
});

test("opt-in --a11y runs axe-core, catches ARIA errors, respects ignoreRules, and stays silent by default", async () => {
    const brokenA11yHtml = `<!doctype html>
    <html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111; background: #fff; }</style></head>
    <body>
      <main>
        <h1>Accessibility check</h1>
        <div role="madeup">Invalid ARIA role</div>
        <button type="button" aria-hidden="true">Focusable hidden button</button>
      </main>
    </body></html>`;

    await withFixture(brokenA11yHtml, async (filePath) => {
        const defaultResult = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(defaultResult.viewports[0].base.findings.filter((item) => item.kind === "a11y").length, 0);

        const a11yResult = await runWithSharedBrowser({
            file: filePath,
            a11y: true,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        const a11yFindings = a11yResult.viewports[0].base.findings.filter((item) => item.kind === "a11y");
        assert.ok(a11yFindings.length >= 2, formatSummary(a11yResult));
        assert.ok(a11yFindings.some((item) => item.ruleId === "aria-roles"), formatSummary(a11yResult));
        assert.ok(a11yFindings.some((item) => item.ruleId === "html-has-lang"), formatSummary(a11yResult));

        const ignoreOne = await runWithSharedBrowser({
            file: filePath,
            a11y: true,
            ignoreRules: ["a11y:aria-roles"],
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        const ignoreOneFindings = ignoreOne.viewports[0].base.findings.filter((item) => item.kind === "a11y");
        assert.equal(ignoreOneFindings.some((item) => item.ruleId === "aria-roles"), false);
        assert.ok(ignoreOneFindings.some((item) => item.ruleId === "html-has-lang"));

        const ignoreAll = await runWithSharedBrowser({
            file: filePath,
            a11y: true,
            ignoreRules: ["a11y"],
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(ignoreAll.viewports[0].base.findings.filter((item) => item.kind === "a11y").length, 0);
    });

    const cleanA11yHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Clean A11y</title>
    <style>body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #111; background: #fff; }</style></head>
    <body>
      <main>
        <h1>Accessible page</h1>
        <p>Proper language, landmark, title, heading order, and contrast.</p>
      </main>
    </body></html>`;

    await withFixture(cleanA11yHtml, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            a11y: true,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(result.viewports[0].base.findings.filter((item) => item.kind === "a11y").length, 0, formatSummary(result));
    });
});

test("v0.3 P0 detectors catch broken-anchor-link, click-intercepted, dark-mode mismatch, hydration, failed stylesheet, CLS, focus-obscured, APCA, CSS blame, and honor data-loupe-ignore", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <link rel="stylesheet" href="http://127.0.0.1:9/missing-loupe-test.css">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; color: #f4f4f5; background: #111114; }
      a { color: #93c5fd; }
      .blocked-wrap { position: relative; display: inline-block; margin: 12px 0; }
      .blocker { position: absolute; inset: 0; z-index: 5; background: rgba(255,255,255,0.01); }
      button.target { position: relative; width: 120px; height: 40px; }
      button.ghost { pointer-events: none; width: 120px; height: 40px; }
      p.thin-dim { font-size: 14px; font-weight: 300; color: #8c8c94; background: #111114; }
      select { display: block; margin-top: 12px; }
      .fixed-cover { position: fixed; top: 0; left: 0; right: 0; height: 50px; background: #000; z-index: 99; }
      .under-fixed { position: fixed; top: 8px; left: 20px; z-index: 1; }
      .shift-target { height: 200px; background: #222; }
    </style></head>
    <body>
      <div class="fixed-cover" aria-hidden="true"></div>
      <a class="under-fixed" href="#real-section">Hidden Focus</a>
      <div style="margin-top: 60px;">
        <p class="thin-dim">Thin muted dark mode text line for APCA contrast warning check.</p>
        <div id="shift-spacer" style="height: 0;"></div>
        <div class="shift-target">Shifting content</div>
        <a href="#does-not-exist">Broken Jump</a>
        <a href="#top">Valid Top</a>
        <a href="#missing-ignored" data-loupe-ignore="broken-anchor-link">Ignored Jump</a>
        <div class="blocked-wrap">
          <button type="button" class="target">Covered Btn</button>
          <div class="blocker"></div>
        </div>
        <button type="button" class="ghost">Pointer None</button>
        <select aria-label="Theme"><option>One</option></select>
        <section id="real-section">Real section</section>
      </div>
      <script>
        console.warn("[Vue warn]: Hydration node mismatch at div.app");
        // A timer can fire before first paint on a busy browser. Shift only
        // after the browser has rendered the spacer at its original height.
        requestAnimationFrame(() => requestAnimationFrame(() => {
            document.getElementById("shift-spacer").style.height = "240px";
        }));
      </script>
    </body></html>`;

    await withFixture(html, async (filePath) => {
        const result = await runWithSharedBrowser({
            file: filePath,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            waitMilliseconds: 250,
            noScreenshots: true,
        });
        const report = result.viewports[0];
        const findingKinds = new Set(report.base.findings.map((item) => item.kind));
        const warningKinds = new Set(report.base.warnings.map((item) => item.kind));

        assert.ok(findingKinds.has("broken-anchor-link"), formatSummary(result));
        assert.equal(
            report.base.findings.some((item) => item.kind === "broken-anchor-link" && /missing-ignored/.test(item.message || "")),
            false,
            "data-loupe-ignore should suppress broken-anchor-link"
        );
        assert.ok(findingKinds.has("click-intercepted"), formatSummary(result));
        assert.ok(findingKinds.has("dark-mode-native-control-mismatch"), formatSummary(result));
        assert.ok(findingKinds.has("hydration-mismatch"), formatSummary(result));
        assert.ok(findingKinds.has("failed-stylesheet"), formatSummary(result));
        assert.ok(findingKinds.has("focus-obscured"), formatSummary(result));
        assert.ok(warningKinds.has("apca-contrast"), formatSummary(result));
        assert.ok(
            findingKinds.has("layout-shift") || warningKinds.has("layout-shift"),
            `Expected layout-shift finding/warning: ${formatSummary(result)}`
        );
        const cssBlamed = report.base.findings.find((item) => Boolean(item.cssRule));
        assert.ok(cssBlamed, `Expected at least one finding with CDP cssRule blame: ${JSON.stringify(report.base.findings)}`);
    });
});

test("extraHTTPHeaders forwards custom auth headers to the target server", async () => {
    const http = await import("node:http");
    let seenHeader = "";
    const server = http.createServer((request, response) => {
        seenHeader = String(request.headers["x-loupe-auth"] || "");
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        response.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Auth</title></head><body><main><h1>Protected</h1></main></body></html>');
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    try {
        const result = await runWithSharedBrowser({
            url: `http://127.0.0.1:${address.port}/`,
            viewports: [VIEWPORT_PRESETS.desktop],
            crawl: false,
            noScreenshots: true,
            extraHTTPHeaders: { "x-loupe-auth": "secret-token-123" },
        });
        assert.equal(result.passed, true, formatSummary(result));
        assert.equal(seenHeader, "secret-token-123");
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
