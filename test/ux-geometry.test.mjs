import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { VIEWPORT_PRESETS, formatSummary, runProbe } from "../src/index.mjs";

async function withHtml(html, callback) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-ux-geom-"));
    const htmlPath = path.join(tempDir, "index.html");
    fs.writeFileSync(htmlPath, html, "utf8");
    try {
        await callback(htmlPath);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

test("gestalt-proximity-violation catches inverted label/heading spacing and passes wrapped labels, hints, and kickers", async () => {
    const invertedLabelHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      form { max-width: 320px; }
      label, input { display: block; width: 100%; box-sizing: border-box; }
      input { height: 36px; margin-bottom: 4px; }
      label.bad { margin-top: 2px; margin-bottom: 16px; }
    </style></head>
    <body>
      <form>
        <label for="first">First name</label>
        <input id="first" type="text">
        <label class="bad" for="last">Last name</label>
        <input id="last" type="text">
      </form>
    </body></html>`;

    await withHtml(invertedLabelHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "gestalt-proximity-violation"), formatSummary(result));
    });

    const invertedHeadingHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      article { max-width: 600px; }
      p { margin: 0; line-height: 1.5; }
      h2 { margin: 6px 0 22px; font-size: 20px; }
    </style></head>
    <body>
      <article>
        <p>This opening paragraph carries enough copy to act as a substantial preceding block inside the article body.</p>
        <h2>Next section</h2>
        <p>This paragraph belongs below the heading but sits much farther away than the previous paragraph.</p>
      </article>
    </body></html>`;

    await withHtml(invertedHeadingHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "gestalt-proximity-violation"), formatSummary(result));
    });

    const cleanGuardsHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      form { max-width: 320px; margin-bottom: 28px; }
      label.wrapped { display: block; margin-bottom: 18px; }
      label.wrapped span { display: block; margin-bottom: 4px; }
      input { display: block; width: 100%; height: 36px; box-sizing: border-box; }
      .hint { margin: 2px 0 6px; font-size: 12px; color: #52525b; }
      article { max-width: 560px; }
      .kicker { margin: 0 0 4px; font-size: 12px; color: #52525b; }
      article h2 { margin: 0 0 12px; font-size: 20px; }
    </style></head>
    <body>
      <form>
        <label class="wrapped"><span>Email</span><input type="email" aria-label="Email"></label>
        <label for="api-key">API key</label>
        <p class="hint">Stored locally in your browser.</p>
        <input id="api-key" type="text">
      </form>
      <article>
        <p class="kicker">Dec 2026</p>
        <h2>Release notes</h2>
        <p>Regular article body copy below a short date kicker.</p>
      </article>
    </body></html>`;

    await withHtml(cleanGuardsHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(
            result.viewports[0].base.warnings.some((item) => item.kind === "gestalt-proximity-violation"),
            false,
            formatSummary(result)
        );
    });
});

test("non-concentric-radius catches pinched nested frames and passes concentric, split-corner, and Tailwind rounded-xl/lg", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      .outer { width: 320px; padding: 8px; border: 1px solid #d4d4d8; border-radius: 16px; background: #fff; }
      .inner { width: 100%; height: 120px; border-radius: 16px; background: #f4f4f5; }
    </style></head>
    <body><div class="outer"><div class="inner"></div></div></body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        const warning = result.viewports[0].base.warnings.find((item) => item.kind === "non-concentric-radius");
        assert.ok(warning, formatSummary(result));
        assert.match(warning.message, /~7px|~8px/);
    });

    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; display: flex; gap: 20px; }
      .concentric-outer { width: 280px; padding: 8px; border: 1px solid #d4d4d8; border-radius: 16px; background: #fff; }
      .concentric-inner { width: 100%; height: 100px; border-radius: 7px; background: #f4f4f5; }
      .tailwind-outer { width: 280px; padding: 12px; border: 1px solid #d4d4d8; border-radius: 12px; background: #fff; }
      .tailwind-inner { width: 100%; height: 100px; border-radius: 8px; background: #f4f4f5; }
      .split-outer { width: 280px; padding: 8px; border: 1px solid #d4d4d8; border-radius: 16px; background: #fff; }
      .split-inner { width: 100%; height: 100px; border-radius: 7px 7px 0 0; background: #f4f4f5; }
    </style></head>
    <body>
      <div class="concentric-outer"><div class="concentric-inner"></div></div>
      <div class="tailwind-outer"><div class="tailwind-inner"></div></div>
      <div class="split-outer"><div class="split-inner"></div></div>
    </body></html>`;

    await withHtml(cleanHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(
            result.viewports[0].base.warnings.some((item) => item.kind === "non-concentric-radius"),
            false,
            formatSummary(result)
        );
    });
});

test("orphan-radio-input catches unnamed and unchecked lone radios while exempting pre-checked single item and valid groups", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body>
      <form>
        <label><input type="radio" name="plan"> Sole unchecked option</label>
        <label><input type="radio"> Unnamed option</label>
      </form>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        const matches = result.viewports[0].base.warnings.filter((item) => item.kind === "orphan-radio-input");
        assert.equal(matches.length, 2, formatSummary(result));
    });

    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
    <body>
      <form>
        <label><input type="radio" name="address" checked> Default saved address</label>
        <label><input type="radio" name="tier"> Free</label>
        <div hidden><label><input type="radio" name="tier"> Pro</label></div>
      </form>
    </body></html>`;

    await withHtml(cleanHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(
            result.viewports[0].base.warnings.some((item) => item.kind === "orphan-radio-input"),
            false,
            formatSummary(result)
        );
    });
});

test("destructive-cta-adjacent warns on crowded Save+Delete and exempts Cancel+Delete, Save for later+Remove, and wide gap", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      .actions { display: flex; gap: 6px; }
      button { height: 34px; padding: 0 14px; border: 1px solid #d4d4d8; background: #ffffff; color: #111114; border-radius: 8px; }
    </style></head>
    <body>
      <div class="actions">
        <button type="button">Save</button>
        <button type="button">Delete</button>
      </div>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "destructive-cta-adjacent"), formatSummary(result));
    });

    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; display: flex; flex-direction: column; gap: 16px; }
      .row { display: flex; gap: 8px; }
      .wide { gap: 24px; }
      button { height: 34px; padding: 0 14px; border: 1px solid #d4d4d8; background: #ffffff; color: #111114; border-radius: 8px; }
      .danger { background: #dc2626; color: #ffffff; border-color: #dc2626; }
    </style></head>
    <body>
      <div class="row"><button type="button">Cancel</button><button type="button" class="danger">Delete</button></div>
      <div class="row"><button type="button">Save for later</button><button type="button">Remove</button></div>
      <div class="row"><button type="button">Apply</button><button type="button">Remove filter</button></div>
      <div class="row wide"><button type="button">Save</button><button type="button" class="danger">Delete</button></div>
    </body></html>`;

    await withHtml(cleanHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(
            result.viewports[0].base.warnings.some((item) => item.kind === "destructive-cta-adjacent"),
            false,
            formatSummary(result)
        );
    });
});

test("double-leading-icon catches stacked icons before text and passes state-swap and trailing chevron buttons", async () => {
    const brokenHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; }
      button { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; }
      svg { width: 14px; height: 14px; }
    </style></head>
    <body>
      <button type="button" aria-expanded="false">
        <svg viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></svg>
        <svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10"/></svg>
        <span>Project</span>
      </button>
    </body></html>`;

    await withHtml(brokenHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.ok(result.viewports[0].base.warnings.some((item) => item.kind === "double-leading-icon"), formatSummary(result));
    });

    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; padding: 24px; font-family: system-ui, sans-serif; display: flex; gap: 12px; }
      button { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; }
      svg { width: 14px; height: 14px; }
    </style></head>
    <body>
      <button type="button" aria-expanded="true">
        <svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10"/></svg>
        <span>Project</span>
      </button>
      <button type="button" aria-expanded="false">
        <svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10"/></svg>
        <span>Settings</span>
        <svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg>
      </button>
    </body></html>`;

    await withHtml(cleanHtml, async (filePath) => {
        const result = await runProbe({ file: filePath, viewports: [VIEWPORT_PRESETS.desktop], crawl: false, noScreenshots: true });
        assert.equal(
            result.viewports[0].base.warnings.some((item) => item.kind === "double-leading-icon"),
            false,
            formatSummary(result)
        );
    });
});
