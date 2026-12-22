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
