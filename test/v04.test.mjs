import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { launchBrowser, loadPlaywright } from "../src/browser.mjs";
import {
    auditPage,
    buildVlmHandoff,
    createMcpHandler,
    decodePngBuffer,
    discoverFrameworkRoutes,
    discoverRoutes,
    discoverStorybookStories,
    extractBreakpointViewports,
    formatSummary,
    loadConfigFile,
    parseArguments,
    runProbe,
    runStorybookProbe,
    startManagedServer,
    withLoupe,
} from "../src/index.mjs";

function makeTempDir(prefix) {
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

async function withHtmlFixture(html, callback) {
    const tempDir = makeTempDir("loupe-v04-");
    const htmlPath = path.join(tempDir, "index.html");
    fs.writeFileSync(htmlPath, html, "utf8");
    try {
        await callback(htmlPath, tempDir);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
}

test("v0.4 CLI parsing and .louperc.json support sweep, serve, discover, pixelContrast, vlmHandoff", () => {
    const parsed = parseArguments([
        "http://127.0.0.1:5173",
        "--sweep",
        "4",
        "--serve",
        "npm run dev",
        "--serve-timeout",
        "15000",
        "--discover",
        "8",
        "--project-dir",
        "./app",
        "--no-pixel-contrast",
        "--vlm-handoff",
    ]);
    assert.equal(parsed.sweep, 4);
    assert.equal(parsed.serve, "npm run dev");
    assert.equal(parsed.serveTimeout, 15000);
    assert.equal(parsed.discover, 8);
    assert.equal(parsed.projectDir, "./app");
    assert.equal(parsed.pixelContrast, false);
    assert.equal(parsed.vlmHandoff, true);

    const defaultsSweep = parseArguments(["http://127.0.0.1:5173", "--sweep", "--discover"]);
    assert.equal(defaultsSweep.sweep, 6);
    assert.equal(defaultsSweep.discover, 10);

    const tempDir = makeTempDir("loupe-cfg-v04-");
    try {
        const cfgPath = path.join(tempDir, ".louperc.json");
        fs.writeFileSync(
            cfgPath,
            JSON.stringify({
                sweep: 5,
                discover: 6,
                pixelContrast: false,
                vlmHandoff: true,
                serveTimeout: 12000,
            }),
            "utf8"
        );
        const loaded = loadConfigFile(cfgPath);
        assert.equal(loaded.sweep, 5);
        assert.equal(loaded.discover, 6);
        assert.equal(loaded.pixelContrast, false);
        assert.equal(loaded.vlmHandoff, true);
        assert.equal(loaded.serveTimeout, 12000);
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("pure-Node decodePngBuffer and default-pass dual-capture pixel-contrast catch text over bright gradient", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: system-ui, sans-serif; }
      .hero { width: 100%; height: 260px; background: linear-gradient(90deg, #f8fafc 0%, #e2e8f0 100%); display: flex; align-items: center; justify-content: center; }
      h1 { font-size: 28px; margin: 0; color: #f1f5f9; }
    </style></head>
    <body><section class="hero"><h1>Faded Headline</h1></section></body></html>`;

    await withHtmlFixture(html, async (htmlPath) => {
        const result = await runProbe({
            file: htmlPath,
            viewports: ["desktop"],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(result.passed, false, formatSummary(result));
        assert.ok(
            result.viewports[0].base.findings.some((item) => item.kind === "pixel-contrast"),
            formatSummary(result)
        );
    });

    const cleanHtml = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body { margin: 0; font-family: system-ui, sans-serif; }
      .hero { width: 100%; height: 260px; background: linear-gradient(90deg, #0f172a 0%, #1e293b 100%); display: flex; align-items: center; justify-content: center; }
      h1 { font-size: 28px; margin: 0; color: #f8fafc; }
    </style></head>
    <body><section class="hero"><h1>Sharp Headline</h1></section></body></html>`;

    await withHtmlFixture(cleanHtml, async (htmlPath) => {
        const result = await runProbe({
            file: htmlPath,
            viewports: ["desktop"],
            crawl: false,
            noScreenshots: true,
            strictWarnings: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    });

    // Verify decodePngBuffer rejects invalid signature cleanly.
    assert.throws(() => decodePngBuffer(Buffer.from("not-a-png")), /Invalid PNG/);
});

test("smart @media breakpoint --sweep catches overflow visible only near breakpoint edge", async () => {
    const html = `<!doctype html>
    <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; font-family: system-ui, sans-serif; }
      .box { padding: 20px; width: 100%; }
      @media (min-width: 820px) and (max-width: 900px) {
        .box { width: 1120px; }
      }
    </style></head>
    <body><main class="box"><h1>Edge Breakpoint</h1></main></body></html>`;

    await withHtmlFixture(html, async (htmlPath) => {
        const withoutSweep = await runProbe({
            file: htmlPath,
            viewports: ["desktop", "mobile"],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(withoutSweep.passed, true, formatSummary(withoutSweep));

        const withSweep = await runProbe({
            file: htmlPath,
            viewports: ["desktop", "mobile"],
            sweep: 6,
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(withSweep.passed, false, formatSummary(withSweep));
        assert.ok(Array.isArray(withSweep.sweepViewports) && withSweep.sweepViewports.length > 0);
        const sweepHit = withSweep.viewports.some(
            (report) =>
                report.viewport.startsWith("sweep-") &&
                report.base.findings.some((finding) => finding.kind === "horizontal-overflow")
        );
        assert.equal(sweepHit, true, formatSummary(withSweep));
    });

    // Direct extractBreakpointViewports sanity check on a page.
    const playwright = loadPlaywright([process.cwd()]);
    const browser = await launchBrowser(playwright);
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
        await page.setContent("<style>@media (max-width: 640px) { body { color: red; } }</style><h1>Ok</h1>");
        const viewports = await extractBreakpointViewports(page, { maxWidths: 4, existingViewports: [] });
        assert.ok(viewports.some((item) => item.width === 640));
    } finally {
        await browser.close();
    }
});

test("startManagedServer boots a local HTTP server, detects URL, probes cleanly, and closes it", async () => {
    const tempDir = makeTempDir("loupe-serve-");
    const serverScript = path.join(tempDir, "mini-server.mjs");
    fs.writeFileSync(
        serverScript,
        `import http from "node:http";
const server = http.createServer((request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Served</title></head><body><h1>Ready</h1></body></html>');
});
server.listen(0, "127.0.0.1", () => {
  const addr = server.address();
  console.log("listening at http://127.0.0.1:" + addr.port);
});
`,
        "utf8"
    );

    let managed = null;
    try {
        managed = await startManagedServer({
            command: `node "${serverScript}"`,
            cwd: tempDir,
            timeoutMs: 10000,
        });
        assert.match(managed.url, /^http:\/\/127\.0\.0\.1:\d+/);
        const result = await runProbe({
            url: managed.url,
            viewports: ["desktop"],
            crawl: false,
            noScreenshots: true,
        });
        assert.equal(result.passed, true, formatSummary(result));
    } finally {
        if (managed) {
            managed.close();
        }
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("discoverFrameworkRoutes, discoverRoutes (sitemap + links), and login-wall detection work", async () => {
    const tempDir = makeTempDir("loupe-routes-");
    fs.mkdirSync(path.join(tempDir, "app", "pricing"), { recursive: true });
    fs.mkdirSync(path.join(tempDir, "app", "blog", "[slug]"), { recursive: true });
    fs.mkdirSync(path.join(tempDir, "app", "api", "health"), { recursive: true });
    fs.writeFileSync(path.join(tempDir, "app", "page.tsx"), "export default function Page() { return null; }");
    fs.writeFileSync(path.join(tempDir, "app", "pricing", "page.tsx"), "export default function Pricing() { return null; }");
    fs.writeFileSync(path.join(tempDir, "app", "blog", "[slug]", "page.tsx"), "export default function Post() { return null; }");
    fs.writeFileSync(path.join(tempDir, "app", "api", "health", "route.ts"), "export function GET() {}");

    const frameworkRoutes = discoverFrameworkRoutes(tempDir);
    assert.deepEqual(frameworkRoutes, ["/", "/pricing"]);

    const server = http.createServer((request, response) => {
        if (request.url === "/sitemap.xml") {
            const port = server.address().port;
            response.writeHead(200, { "Content-Type": "application/xml" });
            response.end(`<urlset><url><loc>http://127.0.0.1:${port}/docs</loc></url></urlset>`);
            return;
        }
        if (request.url === "/login") {
            response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
            response.end(
                '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sign in</title></head><body><h1>Sign in</h1><form><label for="pw">Password</label><input id="pw" type="password"></form></body></html>'
            );
            return;
        }
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        response.end(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Home</title></head><body><h1>Home</h1><a href="/about">About</a></body></html>'
        );
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    const playwright = loadPlaywright([process.cwd()]);
    const browser = await launchBrowser(playwright);
    try {
        const discovered = await discoverRoutes({
            baseUrl: `http://127.0.0.1:${port}/`,
            projectDir: tempDir,
            maxRoutes: 10,
            browser,
        });
        assert.ok(discovered.routes.includes(`http://127.0.0.1:${port}/docs`));
        assert.ok(discovered.routes.includes(`http://127.0.0.1:${port}/pricing`));
        assert.ok(discovered.routes.includes(`http://127.0.0.1:${port}/about`));

        const loginResult = await runProbe({
            url: `http://127.0.0.1:${port}/login`,
            viewports: ["desktop"],
            crawl: false,
            noScreenshots: true,
            browser,
        });
        assert.ok(
            loginResult.viewports[0].base.warnings.some((item) => item.kind === "login-wall"),
            formatSummary(loginResult)
        );
    } finally {
        await browser.close();
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("v0.4 detectors catch transformed-fixed-trap, stacking-context-clip, unsized-media, reduced-motion-ignored, quirks-mode, and webfont-fallback", async () => {
    const server = http.createServer((request, response) => {
        if (request.url === "/photo.png") {
            const png = Buffer.from(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
                "base64"
            );
            response.writeHead(200, { "Content-Type": "image/png" });
            response.end(png);
            return;
        }
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        // Intentionally omit <!doctype html> to trigger CDP QuirksModeIssue.
        response.end(`<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>
          @font-face { font-family: "MissingCustomBrand"; src: url("http://127.0.0.1:9/no-font.woff2") format("woff2"); }
          @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
          body { margin: 0; padding: 20px; font-family: "MissingCustomBrand", Arial, sans-serif; }
          .transformed-box { transform: translateZ(0); width: 320px; height: 180px; border: 1px solid #d4d4d8; position: relative; }
          .trapped-fixed { position: fixed; inset: 0; background: rgba(0,0,0,0.08); }
          .clip-box { width: 240px; height: 48px; overflow: hidden; border: 1px solid #d4d4d8; position: relative; margin-top: 12px; }
          .popup { position: absolute; top: 8px; left: 8px; width: 160px; height: 140px; background: #fff; border: 1px solid #999; z-index: 20; }
          img.raw { width: 240px; height: 140px; display: block; margin-top: 12px; }
          .spinner { width: 32px; height: 32px; background: #2563eb; animation: spin 2s linear infinite; margin-top: 12px; }
        </style></head>
        <body>
          <h1>Quirks and traps</h1>
          <div class="transformed-box"><div class="trapped-fixed" role="banner" aria-label="Trapped"></div></div>
          <div class="clip-box"><div class="popup" role="menu">Item A</div></div>
          <img class="raw" alt="Sample" src="/photo.png">
          <div class="spinner"></div>
        </body></html>`);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    try {
        const result = await runProbe({
            url: `http://127.0.0.1:${port}/`,
            viewports: ["desktop"],
            crawl: false,
            noScreenshots: true,
        });
        const findings = new Set(result.viewports[0].base.findings.map((item) => item.kind));
        const warnings = new Set(result.viewports[0].base.warnings.map((item) => item.kind));
        assert.ok(findings.has("transformed-fixed-trap"), formatSummary(result));
        assert.ok(findings.has("stacking-context-clip"), formatSummary(result));
        assert.ok(warnings.has("unsized-media"), formatSummary(result));
        assert.ok(warnings.has("reduced-motion-ignored"), formatSummary(result));
        assert.ok(warnings.has("quirks-mode"), formatSummary(result));
        assert.ok(warnings.has("webfont-fallback"), formatSummary(result));
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
});

test("auditPage and withLoupe Playwright bridge work on navigated pages", async () => {
    const playwright = loadPlaywright([process.cwd()]);
    const browser = await launchBrowser(playwright);
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
        await page.setContent(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Clean</title></head><body><h1>Hello</h1><button type="button">Go</button></body></html>'
        );
        const cleanReport = await auditPage(page);
        assert.equal(cleanReport.passed, true);
        cleanReport.assertClean();

        let capturedFixtures = null;
        const fakeTest = {
            extend(fixtures) {
                capturedFixtures = fixtures;
                return { extended: true };
            },
        };
        const extended = withLoupe(fakeTest, { strictWarnings: true });
        assert.deepEqual(extended, { extended: true });
        let usedFixture = null;
        await capturedFixtures.loupe({ page }, async (fixture) => {
            usedFixture = fixture;
        });
        const bridgedReport = await usedFixture.assertClean();
        assert.equal(bridgedReport.passed, true);
    } finally {
        await browser.close();
    }
});

test("runStorybookProbe serves static storybook directory, filters stories, and probes them", async () => {
    const tempDir = makeTempDir("loupe-sb-");
    try {
        fs.writeFileSync(
            path.join(tempDir, "index.json"),
            JSON.stringify({
                v: 5,
                entries: {
                    "button--primary": { id: "button--primary", title: "Components/Button", name: "Primary", type: "story" },
                    "card--docs": { id: "card--docs", title: "Components/Card", name: "Docs", type: "docs" },
                },
            }),
            "utf8"
        );
        fs.writeFileSync(
            path.join(tempDir, "iframe.html"),
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Story</title></head><body style="margin:0;padding:24px;font-family:system-ui"><button type="button">Story Button</button></body></html>',
            "utf8"
        );
        const stories = await discoverStorybookStories("http://127.0.0.1:1", { filter: "button" }).catch(() => []);
        assert.ok(Array.isArray(stories));

        const batch = await runStorybookProbe({
            target: tempDir,
            filter: "button",
            limit: 5,
            probeOptions: { viewports: ["desktop"], noScreenshots: true },
        });
        assert.equal(batch.passed, true);
        assert.equal(batch.stories.length, 1);
        assert.equal(batch.stories[0].id, "button--primary");
    } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});

test("buildVlmHandoff and MCP vlm_handoff/discover_routes enforce deterministic gate", async () => {
    const blocked = buildVlmHandoff({ passed: false, totalFindings: 2, totalWarnings: 0, url: "http://127.0.0.1:5173" });
    assert.equal(blocked.shouldEscalate, false);
    assert.equal(blocked.evidence.length, 0);

    const passed = buildVlmHandoff({
        passed: true,
        totalFindings: 0,
        totalWarnings: 0,
        url: "http://127.0.0.1:5173",
        proof: {
            files: {
                desktopLight: "desktop-light.png",
                cropHero: "crop-hero.png",
            },
        },
    });
    assert.equal(passed.shouldEscalate, true);
    assert.equal(passed.evidence.length, 2);
    assert.equal(passed.rubric.length, 8);

    const blockedWalkthrough = buildVlmHandoff(
        { passed: false, totalFindings: 1, totalWarnings: 0, url: "http://127.0.0.1:5173" },
        { mode: "walkthrough", userGoal: "Invite a teammate" }
    );
    assert.equal(blockedWalkthrough.shouldEscalate, false);
    assert.equal(blockedWalkthrough.walkthrough, undefined);

    const walkthroughOnly = buildVlmHandoff(
        {
            passed: true,
            totalFindings: 0,
            totalWarnings: 0,
            url: "http://127.0.0.1:5173",
            viewports: [{ viewport: "desktop-1280x720", base: { interactiveCount: 14 } }],
        },
        { mode: "walkthrough", userGoal: "Invite a teammate" }
    );
    assert.equal(walkthroughOnly.shouldEscalate, true);
    assert.equal(walkthroughOnly.mode, "walkthrough");
    assert.equal(walkthroughOnly.rubric.length, 0);
    assert.equal(walkthroughOnly.walkthrough.userGoal, "Invite a teammate");
    assert.equal(walkthroughOnly.walkthrough.interactiveCount, 14);
    assert.equal(walkthroughOnly.walkthrough.protocol.executionMode, "interactive-browser-trajectory");
    assert.equal(walkthroughOnly.walkthrough.protocol.reportRubric.length, 7);
    assert.match(walkthroughOnly.walkthrough.protocol.evaluatorPerScreenSchema.confusionRating, /slightly confusing/);

    const handler = createMcpHandler();
    const listResp = await handler.handleMessage({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const names = listResp.result.tools.map((tool) => tool.name);
    assert.ok(names.includes("discover_routes"));
    assert.ok(names.includes("vlm_handoff"));

    const callResp = await handler.handleMessage({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
            name: "vlm_handoff",
            arguments: {
                probeResult: { passed: true, totalFindings: 0, totalWarnings: 0, url: "http://127.0.0.1:5173" },
                mode: "both",
                userGoal: "Export invoice PDF",
            },
        },
    });
    assert.equal(callResp.result.isError, false);
    const parsedPacket = JSON.parse(callResp.result.content[0].text);
    assert.equal(parsedPacket.shouldEscalate, true);
    assert.equal(parsedPacket.mode, "both");
    assert.equal(parsedPacket.rubric.length, 8);
    assert.equal(parsedPacket.walkthrough.userGoal, "Export invoice PDF");
});
