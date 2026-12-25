import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import {
    addTasteEntry,
    buildVariantReviewHtml,
    createMcpHandler,
    formatAgentSummary,
    formatSummary,
    initTasteBank,
    listTasteBank,
    parseArguments,
    queryTasteBank,
    runProbe,
} from "../src/index.mjs";

const BIN_PATH = path.resolve(process.cwd(), "bin", "loupe.mjs");

function readPngDimensions(filePath) {
    const buffer = fs.readFileSync(filePath);
    assert.equal(buffer.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `Expected PNG signature for ${filePath}`);
    return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
    };
}

function makeTempDir(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeCleanFixture(directory) {
    const htmlPath = path.join(directory, "clean.html");
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Clean Fixture</title>
<style>
  :root { --bg: #ffffff; --fg: #111114; --muted: #52525b; --surface: #f4f4f5; }
  :root.dark, [data-theme="dark"] { --bg: #111114; --fg: #f4f4f5; --muted: #a1a1aa; --surface: #1f1f23; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, sans-serif; background: var(--bg); color: var(--fg); }
  header { display: flex; align-items: center; justify-content: space-between; padding: 16px 24px; }
  nav { display: flex; gap: 16px; }
  nav a { color: var(--fg); text-decoration: none; font-size: 14px; }
  main { max-width: 960px; margin: 0 auto; padding: 64px 24px; }
  h1 { font-size: 48px; line-height: 1.05; margin: 0 0 16px; }
  p { font-size: 16px; line-height: 1.5; color: var(--muted); max-width: 58ch; margin: 0 0 24px; }
  .cta { display: inline-flex; align-items: center; justify-content: center; height: 40px; padding: 0 20px; border: 0; border-radius: 999px; background: var(--fg); color: var(--bg); font-size: 14px; font-weight: 500; cursor: pointer; }
  .cta:hover { opacity: 0.88; }
  .cta:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }
</style>
</head>
<body>
  <header>
    <strong>Fixture</strong>
    <nav aria-label="Main">
      <a href="#features">Features</a>
      <a href="#docs">Docs</a>
    </nav>
  </header>
  <main>
    <h1 id="features">Clarity over clutter</h1>
    <p id="docs">A clean fixture page that passes deterministic geometry checks while still producing HiDPI visual proofs.</p>
    <button type="button" class="cta" id="primary-cta">Get started</button>
  </main>
  <script>
    document.getElementById("primary-cta").addEventListener("click", (event) => {
      event.currentTarget.textContent = "Started";
    });
  </script>
</body>
</html>`;
    fs.writeFileSync(htmlPath, html, "utf8");
    return htmlPath;
}

test("parseArguments handles --proof, --themes, --dpr, and --before", () => {
    const parsed = parseArguments([
        "--url",
        "http://127.0.0.1:5173",
        "--proof",
        "artifacts/proof",
        "--themes",
        "light,dark",
        "--dpr",
        "2",
        "--before",
        "artifacts/prev",
    ]);
    assert.equal(parsed.proofDirectory, "artifacts/proof");
    assert.deepEqual(parsed.themes, ["light", "dark"]);
    assert.equal(parsed.dpr, 2);
    assert.equal(parsed.beforePath, "artifacts/prev");

    assert.throws(() => parseArguments(["--url", "http://127.0.0.1:5173", "--themes", "neon"]), /Invalid value/);
    assert.throws(() => parseArguments(["--url", "http://127.0.0.1:5173", "--dpr", "5"]), /Invalid value/);
});

test("runProbe captures clean HiDPI Proof Pack and before/after diff pair even when passing", async () => {
    const tempDir = makeTempDir("loupe-proof-test-");
    try {
        const htmlPath = writeCleanFixture(tempDir);
        const firstProofDir = path.join(tempDir, "proof-1");
        const secondProofDir = path.join(tempDir, "proof-2");

        const firstResult = await runProbe({
            file: htmlPath,
            crawl: false,
            viewports: ["desktop", "mobile"],
            proofDirectory: firstProofDir,
            themes: ["light", "dark"],
            dpr: 2,
        });
        assert.equal(firstResult.passed, true);
        assert.ok(firstResult.proof);

        const expectedFiles = [
            "desktop-light.png",
            "desktop-dark.png",
            "tablet-light.png",
            "mobile-light.png",
            "mobile-dark.png",
            "mobile-full.png",
            "crop-hero.png",
            "crop-controls.png",
            "states-strip.png",
            "desktop-light-grid.png",
            "proof-sheet.png",
            "review.html",
            "manifest.json",
        ];
        for (const filename of expectedFiles) {
            const fullPath = path.join(firstProofDir, filename);
            assert.equal(fs.existsSync(fullPath), true, `Missing ${filename}`);
        }

        const desktopDimensions = readPngDimensions(path.join(firstProofDir, "desktop-light.png"));
        assert.equal(desktopDimensions.width, 2560, "desktop-light.png should be 2x DPR (1280 * 2)");
        assert.equal(desktopDimensions.height, 1440, "desktop-light.png should be 2x DPR (720 * 2)");

        const secondResult = await runProbe({
            file: htmlPath,
            crawl: false,
            viewports: ["desktop", "mobile"],
            proofDirectory: secondProofDir,
            themes: ["light"],
            dpr: 2,
            beforePath: firstProofDir,
        });
        assert.ok(secondResult.proof.files.diffPair);
        assert.equal(fs.existsSync(path.join(secondProofDir, "diff-pair.png")), true);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("taste bank API, CLI, and variant review harness round-trip cleanly with POSIX paths", () => {
    const tempDir = makeTempDir("loupe-taste-test-");
    try {
        const bankDir = path.join(tempDir, "bank");
        const winImage = path.join(tempDir, "win.png");
        const loseImage = path.join(tempDir, "lose.png");
        fs.writeFileSync(winImage, Buffer.from("89504e470d0a1a0a", "hex"));
        fs.writeFileSync(loseImage, Buffer.from("89504e470d0a1a0a", "hex"));

        const initResult = initTasteBank(bankDir);
        assert.equal(initResult.created, true);

        const firstEntry = addTasteEntry({
            bankDir,
            winPath: winImage,
            losePath: loseImage,
            archetype: "gallery",
            scope: "brand",
            note: "Better focal hierarchy",
            tags: ["minimal", "contrast"],
        });
        assert.match(firstEntry.winImg, /^images\/.+-win\.png$/);
        assert.match(firstEntry.loseImg, /^images\/.+-lose\.png$/);
        assert.equal(fs.existsSync(firstEntry.winPath), true);

        addTasteEntry({
            bankDir,
            winPath: winImage,
            archetype: "dashboard",
            scope: "general",
            note: "Cleaner table alignment",
        });

        const ranked = queryTasteBank({ bankDir, archetype: "gallery", scope: "brand", limit: 2 });
        assert.equal(ranked.total, 2);
        assert.equal(ranked.entries[0].id, firstEntry.id);

        const summary = listTasteBank(bankDir);
        assert.equal(summary.total, 2);
        assert.equal(summary.byArchetype.gallery, 1);

        const reviewOut = path.join(tempDir, "variants", "review.html");
        const review = buildVariantReviewHtml({
            variants: [winImage, loseImage],
            labels: ["Quiet", "Editorial"],
            outPath: reviewOut,
            title: "Hero test",
        });
        assert.equal(review.count, 2);
        const reviewHtml = fs.readFileSync(reviewOut, "utf8");
        assert.ok(reviewHtml.includes("Quiet"));
        assert.ok(reviewHtml.includes("loupe taste add"));

        const cliList = spawnSync(process.execPath, [BIN_PATH, "taste", "list", "--bank", bankDir, "--json"], {
            encoding: "utf8",
        });
        assert.equal(cliList.status, 0, cliList.stderr);
        assert.equal(JSON.parse(cliList.stdout).total, 2);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("responsive preset enables touch emulation on tablet/mobile/reflow and triggers pointer: coarse", async () => {
    const parsed = parseArguments(["--url", "http://127.0.0.1:5173", "--preset", "responsive"]);
    assert.equal(parsed.viewports.length, 5);
    assert.equal(parsed.viewports[0].width, 1440);
    assert.equal(parsed.viewports[0].touch, false);
    assert.equal(parsed.viewports[1].width, 1920);
    assert.equal(parsed.viewports[1].touch, false);
    assert.equal(parsed.viewports[2].width, 768);
    assert.equal(parsed.viewports[2].touch, true);
    assert.equal(parsed.viewports[2].isMobile, false);
    assert.equal(parsed.viewports[3].width, 390);
    assert.equal(parsed.viewports[3].touch, true);
    assert.equal(parsed.viewports[3].isMobile, false);
    assert.equal(parsed.viewports[4].width, 320);
    assert.equal(parsed.viewports[4].touch, true);
    assert.equal(parsed.viewports[4].isMobile, false);

    const tempDir = makeTempDir("loupe-touch-test-");
    try {
        const htmlPath = path.join(tempDir, "coarse.html");
        fs.writeFileSync(
            htmlPath,
            `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  button { width: 16px; height: 16px; border: 0; background: #111; color: #fff; font-size: 10px; }
  @media (pointer: coarse) { button { width: 44px; height: 44px; font-size: 14px; } }
</style></head><body><button type="button">OK</button></body></html>`,
            "utf8"
        );
        const result = await runProbe({
            file: htmlPath,
            crawl: false,
            viewports: ["desktop", "mobile"],
        });
        const desktopReport = result.viewports.find((item) => item.viewport.startsWith("desktop"));
        const mobileReport = result.viewports.find((item) => item.viewport.startsWith("mobile"));
        assert.ok(desktopReport.base.warnings.some((warning) => warning.kind === "tiny-target"));
        assert.equal(
            mobileReport.base.warnings.some((warning) => warning.kind === "tiny-target"),
            false,
            "mobile @media (pointer: coarse) should bump button to 44x44 and clear tiny-target"
        );
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("MCP taste_bank tool and probe_ui proofDir forwarding work end-to-end", async () => {
    const tempDir = makeTempDir("loupe-mcp-taste-");
    try {
        const bankDir = path.join(tempDir, "bank");
        const winImage = path.join(tempDir, "win.png");
        fs.writeFileSync(winImage, Buffer.from("89504e470d0a1a0a", "hex"));

        let capturedPayload = null;
        const handler = createMcpHandler({
            cwd: tempDir,
            runViaDaemonFn: async (payload) => {
                capturedPayload = payload;
                return {
                    url: "http://127.0.0.1:4173",
                    durationMs: 120,
                    totalFindings: 0,
                    totalWarnings: 0,
                    passed: true,
                    viewports: [],
                    proof: { files: { proofSheet: path.join(tempDir, "proof", "proof-sheet.png") } },
                };
            },
        });

        const initResponse = await handler.handleMessage({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "taste_bank", arguments: { action: "init", bankDir: "bank" } },
        });
        assert.equal(initResponse.result.isError, false);

        const addResponse = await handler.handleMessage({
            jsonrpc: "2.0",
            id: 2,
            method: "tools/call",
            params: {
                name: "taste_bank",
                arguments: { action: "add", bankDir: "bank", winPath: "win.png", note: "Sharp rhythm", archetype: "docs" },
            },
        });
        assert.equal(JSON.parse(addResponse.result.content[0].text).archetype, "docs");

        const queryResponse = await handler.handleMessage({
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: { name: "taste_bank", arguments: { action: "query", bankDir: "bank", archetype: "docs" } },
        });
        assert.equal(JSON.parse(queryResponse.result.content[0].text).total, 1);

        const probeResponse = await handler.handleMessage({
            jsonrpc: "2.0",
            id: 4,
            method: "tools/call",
            params: { name: "probe_ui", arguments: { url: "http://127.0.0.1:4173", proofDir: "proof", dpr: 2 } },
        });
        assert.equal(capturedPayload.proofDirectory, path.join(tempDir, "proof"));
        assert.equal(capturedPayload.dpr, 2);
        assert.ok(probeResponse.result.content[0].text.includes("proof:"));
        assert.equal(fs.existsSync(path.join(bankDir, "bank.jsonl")), true);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("proof capture uses fresh colorScheme context, waits for transitions, and preserves class-only dark themes", async () => {
    const tempDir = makeTempDir("loupe-dark-proof-");
    try {
        const mediaHtmlPath = path.join(tempDir, "media-dark.html");
        const lightBackdrop = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#fafafa"/></svg>');
        const darkBackdrop = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#111114"/></svg>');
        fs.writeFileSync(
            mediaHtmlPath,
            `<!doctype html>
<html lang="en" data-theme="crucible">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Media Dark Fixture</title>
<style>
  :root { --bg: #fafafa; --fg: #111114; --cta-bg: #181818; --cta-fg: #ffffff; color-scheme: light; }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) { --bg: #111114; --fg: #ffffff; --cta-bg: #ffffff; --cta-fg: #0d0d0d; color-scheme: dark; }
  }
  html, body { margin: 0; background: var(--bg); color: var(--fg); font-family: system-ui, sans-serif; }
  .backdrop { position: fixed; inset: 0; z-index: 0; }
  .backdrop img { width: 100%; height: 100%; object-fit: cover; display: block; }
  main { position: relative; z-index: 1; padding: 80px 40px; }
  .cta { position: fixed; left: 40px; top: 40px; width: 180px; height: 48px; border: 0; border-radius: 999px; background: var(--cta-bg); color: var(--cta-fg); transition: background-color 400ms ease; }
</style>
</head>
<body>
  <picture class="backdrop">
    <source media="(prefers-color-scheme: dark)" srcset="${darkBackdrop}" />
    <img src="${lightBackdrop}" alt="" />
  </picture>
  <main>
    <button type="button" class="cta">Open</button>
  </main>
</body>
</html>`,
            "utf8"
        );

        const mediaProofDir = path.join(tempDir, "media-proof");
        await runProbe({
            file: mediaHtmlPath,
            crawl: false,
            viewports: ["desktop"],
            proofDirectory: mediaProofDir,
            themes: ["light", "dark"],
            dpr: 1,
        });

        const classHtmlPath = writeCleanFixture(tempDir);
        const classProofDir = path.join(tempDir, "class-proof");
        await runProbe({
            file: classHtmlPath,
            crawl: false,
            viewports: ["desktop"],
            proofDirectory: classProofDir,
            themes: ["light", "dark"],
            dpr: 1,
        });

        const { chromium } = await import("playwright-core");
        const chromePath = [
            "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/usr/bin/google-chrome",
        ].find((candidate) => fs.existsSync(candidate));
        const browser = await chromium.launch({ executablePath: chromePath, headless: true });
        try {
            const page = await browser.newPage();
            const sample = async (filePath, points) => {
                const dataUrl = `data:image/png;base64,${fs.readFileSync(filePath).toString("base64")}`;
                return page.evaluate(
                    async ({ url, coords }) => {
                        const image = new Image();
                        await new Promise((resolve, reject) => {
                            image.onload = resolve;
                            image.onerror = reject;
                            image.src = url;
                        });
                        const canvas = document.createElement("canvas");
                        canvas.width = image.naturalWidth;
                        canvas.height = image.naturalHeight;
                        const context = canvas.getContext("2d");
                        context.drawImage(image, 0, 0);
                        return coords.map(([x, y]) => {
                            const [red, green, blue] = context.getImageData(x, y, 1, 1).data;
                            return { red, green, blue };
                        });
                    },
                    { url: dataUrl, coords: points }
                );
            };

            const [mediaLightBackdrop, mediaLightCta] = await sample(path.join(mediaProofDir, "desktop-light.png"), [
                [900, 360],
                [56, 56],
            ]);
            assert.ok(mediaLightBackdrop.red > 235 && mediaLightBackdrop.blue > 235, `Expected light backdrop, got ${JSON.stringify(mediaLightBackdrop)}`);
            assert.ok(mediaLightCta.red < 40 && mediaLightCta.blue < 40, `Expected dark CTA in light mode, got ${JSON.stringify(mediaLightCta)}`);

            const [mediaDarkBackdrop, mediaDarkCta] = await sample(path.join(mediaProofDir, "desktop-dark.png"), [
                [900, 360],
                [56, 56],
            ]);
            assert.ok(mediaDarkBackdrop.red < 35 && mediaDarkBackdrop.blue < 40, `Expected dark backdrop, got ${JSON.stringify(mediaDarkBackdrop)}`);
            assert.ok(mediaDarkCta.red > 240 && mediaDarkCta.blue > 240, `Expected crisp white CTA in dark mode, got ${JSON.stringify(mediaDarkCta)}`);

            const [classDarkBg] = await sample(path.join(classProofDir, "desktop-dark.png"), [[900, 360]]);
            assert.ok(classDarkBg.red < 35 && classDarkBg.blue < 40, `Expected class-only dark bg, got ${JSON.stringify(classDarkBg)}`);
        } finally {
            await browser.close();
        }
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("proof pack computes quantitative 3-panel pixelDiff and catches identical vs changed states", async () => {
    const tempDir = makeTempDir("loupe-pixel-diff-");
    try {
        const beforeHtmlPath = path.join(tempDir, "before.html");
        const afterHtmlPath = path.join(tempDir, "after.html");
        const makeHtml = (buttonColor, headingText) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  body { margin: 0; padding: 64px; background: #111114; color: #ffffff; font-family: system-ui, sans-serif; }
  h1 { margin: 0 0 24px; font-size: 48px; }
  button { padding: 12px 24px; border: 0; border-radius: 999px; background: ${buttonColor}; color: #111114; font-size: 16px; }
</style>
</head>
<body>
  <h1>${headingText}</h1>
  <button type="button">Launch</button>
</body>
</html>`;
        fs.writeFileSync(beforeHtmlPath, makeHtml("#ffffff", "Original title"), "utf8");
        fs.writeFileSync(afterHtmlPath, makeHtml("#fc9132", "Updated title here"), "utf8");

        const baseProofDir = path.join(tempDir, "proof-base");
        const sameProofDir = path.join(tempDir, "proof-same");
        const changedProofDir = path.join(tempDir, "proof-changed");

        await runProbe({
            file: beforeHtmlPath,
            crawl: false,
            viewports: ["desktop"],
            proofDirectory: baseProofDir,
            themes: ["light"],
            dpr: 1,
        });

        const sameResult = await runProbe({
            file: beforeHtmlPath,
            crawl: false,
            viewports: ["desktop"],
            proofDirectory: sameProofDir,
            themes: ["light"],
            dpr: 1,
            beforePath: baseProofDir,
        });
        const sameManifest = JSON.parse(fs.readFileSync(path.join(sameProofDir, "manifest.json"), "utf8"));
        assert.equal(sameManifest.pixelDiff.identical, true);
        assert.equal(sameManifest.pixelDiff.changedPercent, 0);
        assert.equal(sameResult.proof.pixelDiff.changedPixels, 0);

        const changedResult = await runProbe({
            file: afterHtmlPath,
            crawl: false,
            viewports: ["desktop"],
            proofDirectory: changedProofDir,
            themes: ["light"],
            dpr: 1,
            beforePath: baseProofDir,
        });
        const changedManifest = JSON.parse(fs.readFileSync(path.join(changedProofDir, "manifest.json"), "utf8"));
        assert.equal(changedManifest.pixelDiff.identical, false);
        assert.ok(changedManifest.pixelDiff.changedPercent > 0, `Expected changedPercent > 0, got ${JSON.stringify(changedManifest.pixelDiff)}`);
        assert.ok(changedResult.proof.pixelDiff.changedPixels > 0);

        const diffDimensions = readPngDimensions(path.join(changedProofDir, "diff-pair.png"));
        assert.ok(diffDimensions.width >= 1900, `Expected 3-panel diff sheet width >= 1900, got ${diffDimensions.width}`);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("proof pack real rendered pixelContrast catches white text over bright picture behind dark body", async () => {
    const tempDir = makeTempDir("loupe-pixel-contrast-");
    try {
        const brightSvg = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#fafafa"/></svg>');
        const darkSvg = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#111114"/></svg>');
        const htmlPath = path.join(tempDir, "contrast.html");
        const makeHtml = (imgSrc) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  html, body { margin: 0; background: #111114; color: #ffffff; font-family: system-ui, sans-serif; color-scheme: dark; }
  picture { position: fixed; inset: 0; z-index: 0; }
  picture img { width: 100%; height: 100%; object-fit: cover; display: block; }
  main { position: relative; z-index: 1; padding: 80px 64px; }
  h1 { margin: 0; font-size: 48px; color: #ffffff; }
</style>
</head>
<body>
  <picture><img src="${imgSrc}" alt="" /></picture>
  <main><h1>Readable headline</h1></main>
</body>
</html>`;

        fs.writeFileSync(htmlPath, makeHtml(brightSvg), "utf8");
        const badProofDir = path.join(tempDir, "proof-bad");
        await runProbe({
            file: htmlPath,
            crawl: false,
            viewports: ["desktop"],
            proofDirectory: badProofDir,
            themes: ["dark"],
            dpr: 1,
        });
        const badManifest = JSON.parse(fs.readFileSync(path.join(badProofDir, "manifest.json"), "utf8"));
        const badHeading = badManifest.pixelContrast.desktopDark.find((item) => item.role === "h1");
        assert.ok(badHeading, "Expected h1 entry in pixelContrast.desktopDark");
        assert.equal(badHeading.passed, false, `Expected failing contrast on white-over-bright-picture, got ${JSON.stringify(badHeading)}`);
        assert.ok(badHeading.contrast < 3.0, `Expected contrast < 3.0, got ${badHeading.contrast}`);

        fs.writeFileSync(htmlPath, makeHtml(darkSvg), "utf8");
        const goodProofDir = path.join(tempDir, "proof-good");
        await runProbe({
            file: htmlPath,
            crawl: false,
            viewports: ["desktop"],
            proofDirectory: goodProofDir,
            themes: ["dark"],
            dpr: 1,
        });
        const goodManifest = JSON.parse(fs.readFileSync(path.join(goodProofDir, "manifest.json"), "utf8"));
        const goodHeading = goodManifest.pixelContrast.desktopDark.find((item) => item.role === "h1");
        assert.ok(goodHeading, "Expected h1 entry in pixelContrast.desktopDark");
        assert.equal(goodHeading.passed, true, `Expected passing contrast on white-over-dark-picture, got ${JSON.stringify(goodHeading)}`);
        assert.ok(goodHeading.contrast >= 10, `Expected contrast >= 10, got ${goodHeading.contrast}`);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("formatSummary and formatAgentSummary surface pixelDiff stats and pixelContrast warnings", () => {
    const baseResult = {
        url: "https://example.test",
        durationMs: 1200,
        totalFindings: 0,
        totalWarnings: 0,
        passed: true,
        viewports: [],
        proof: {
            files: {
                proofSheet: "proof/proof-sheet.png",
                reviewHtml: "proof/review.html",
                diffPair: "proof/diff-pair.png",
            },
            pixelDiff: {
                changedPixels: 420,
                totalPixels: 10000,
                changedPercent: 4.2,
                maxDelta: 255,
                identical: false,
            },
            pixelContrast: {
                desktopLight: [
                    { role: "h1", text: "Hello", contrast: 15.2, threshold: 3, passed: true, bgHex: "#ffffff", fgHex: "#111114" },
                ],
                desktopDark: [
                    { role: "h1", text: "Dark Hero", contrast: 1.12, threshold: 3, passed: false, bgHex: "#f5f5f5", fgHex: "#ffffff" },
                    { role: "cta", text: "Start now", contrast: 2.35, threshold: 4.5, passed: false, bgHex: "#777777", fgHex: "#aaaaaa" },
                ],
            },
        },
    };

    const textOut = formatSummary(baseResult);
    assert.match(textOut, /diff: proof\/diff-pair\.png \(4\.2% changed\)/);
    assert.match(textOut, /warning \[pixel-contrast\]: 2 low-contrast target\(s\) in rendered proof/);
    assert.match(textOut, /desktopDark h1 "Dark Hero" 1\.12:1 < 3:1/);
    assert.match(textOut, /desktopDark cta "Start now" 2\.35:1 < 4\.5:1/);

    const agentOut = formatAgentSummary(baseResult);
    assert.match(agentOut, /diff: proof\/diff-pair\.png \(4\.2% changed\)/);
    assert.match(agentOut, /warning \[pixel-contrast\]: 2 low-contrast target\(s\) in rendered proof/);

    const cleanResult = {
        ...baseResult,
        proof: {
            files: { diffPair: "proof/diff-pair.png" },
            pixelDiff: { changedPixels: 0, totalPixels: 10000, changedPercent: 0, maxDelta: 0, identical: true },
            pixelContrast: {
                desktopLight: [
                    { role: "h1", text: "Hello", contrast: 15.2, threshold: 3, passed: true, bgHex: "#ffffff", fgHex: "#111114" },
                ],
            },
        },
    };
    const cleanOut = formatSummary(cleanResult);
    assert.match(cleanOut, /diff: proof\/diff-pair\.png \(identical\)/);
    assert.doesNotMatch(cleanOut, /pixel-contrast/);
});
