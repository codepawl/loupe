import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
    PROBE_PRESETS,
    VIEWPORT_PRESETS,
    compareProbeWithBaseline,
    createMcpHandler,
    formatAgentBatchSummary,
    formatAgentSummary,
    formatBatchSummary,
    formatFindingDetail,
    formatGitHubBatchSummary,
    formatGitHubSummary,
    formatSarifReport,
    formatSummary,
    loadConfigFile,
    parseArguments,
    resolveCliOptions,
} from "../src/index.mjs";
import { writeLastRunReceipt } from "../src/receipt.mjs";

test("parseArguments applies default options", () => {
    const options = parseArguments(["--url", "http://127.0.0.1:4173"]);
    assert.equal(options.url, "http://127.0.0.1:4173");
    assert.deepEqual(options.viewports, [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.mobile]);
    assert.equal(options.crawl, true);
    assert.equal(options.maxStates, 8);
    assert.equal(options.waitMilliseconds, 0);
    assert.equal(options.strictWarnings, false);
    assert.equal(options.asJson, false);
});

test("parseArguments parses presets, custom sizes, and flags", () => {
    const options = parseArguments([
        "--file",
        "index.html",
        "--viewports",
        "narrow,1024x640",
        "--no-crawl",
        "--max-states",
        "3",
        "--wait",
        "0",
        "--strict-warnings",
        "--json",
    ]);
    assert.equal(options.file, "index.html");
    assert.deepEqual(options.viewports, [
        VIEWPORT_PRESETS.narrow,
        { name: "1024x640", width: 1024, height: 640, touch: false, isMobile: false },
    ]);
    assert.equal(options.crawl, false);
    assert.equal(options.maxStates, 3);
    assert.equal(options.waitMilliseconds, 0);
    assert.equal(options.strictWarnings, true);
    assert.equal(options.asJson, true);
});

test("parseArguments rejects invalid viewports and unknown flags", () => {
    assert.throws(() => parseArguments(["--viewports", "wide"]), /Invalid viewport/);
    assert.throws(() => parseArguments(["--unknown"]), /Unknown argument/);
});

test("formatFindingDetail formats every finding type without undefined", () => {
    assert.equal(
        formatFindingDetail({
            kind: "overlap",
            first: 'button.first "A"',
            second: 'button.second "B"',
            overlap: "40x20px",
            point: [100, 50],
        }),
        'button.first "A" overlaps button.second "B" (40x20px at 100,50)'
    );
    assert.equal(
        formatFindingDetail({
            kind: "surface-overlap",
            first: 'a "Docs"',
            second: 'header "Top"',
            overlap: "80x12px",
            point: [200, 20],
        }),
        'a "Docs" overlaps header "Top" (80x12px at 200,20)'
    );
    assert.equal(
        formatFindingDetail({
            kind: "text-occluded",
            first: 'header "Top"',
            second: 'h1 "Title"',
            overlap: "200x20px",
            point: [300, 30],
        }),
        'header "Top" overlaps h1 "Title" (200x20px at 300,30)'
    );
    assert.equal(
        formatFindingDetail({
            kind: "disclosure-sibling-shift",
            message: 'Sibling control "Next" shifted 20px vertically relative to disclosure trigger',
        }),
        'Sibling control "Next" shifted 20px vertically relative to disclosure trigger'
    );
    assert.equal(
        formatFindingDetail({
            kind: "viewport-clip",
            element: 'button "Save"',
            sides: ["right"],
        }),
        'button "Save" right'
    );
});

test("formatSummary prints state findings using full detail formatter", () => {
    const summary = formatSummary({
        url: "http://127.0.0.1:8080/page.html",
        passed: false,
        totalFindings: 1,
        totalWarnings: 0,
        viewports: [
            {
                viewport: "desktop-1280x720",
                runtimeErrors: [],
                base: {
                    interactiveCount: 2,
                    findingsTotal: 0,
                    warningsTotal: 0,
                    findings: [],
                    warnings: [],
                    screenshot: null,
                },
                deadControls: [],
                statesWithNewIssues: [
                    {
                        state: "Open Dialog",
                        findingsTotal: 1,
                        findings: [
                            {
                                kind: "surface-overlap",
                                first: 'button "One"',
                                second: 'header "Nav"',
                                overlap: "10x10px",
                                point: [12, 14],
                            },
                        ],
                        screenshot: null,
                    },
                ],
            },
        ],
    });
    assert.match(summary, /loupe FAIL \(1 findings, 0 warnings\)/);
    assert.match(summary, /button "One" overlaps header "Nav" \(10x10px at 12,14\)/);
    assert.doesNotMatch(summary, /undefined/);
});

test("formatSummary formats duplicate-control warnings and new finding kinds cleanly", () => {
    const summary = formatSummary({
        url: "http://127.0.0.1:8080/page.html",
        passed: false,
        totalFindings: 1,
        totalWarnings: 1,
        viewports: [
            {
                viewport: "desktop-1280x720",
                runtimeErrors: [],
                base: {
                    interactiveCount: 4,
                    findingsTotal: 1,
                    warningsTotal: 1,
                    findings: [
                        {
                            kind: "orphan-wrap",
                            element: "div.pills",
                            message: 'Flex row wrapped 1 orphan item (button "Ollama") onto the last line (3+1, 80px unused on previous row)',
                        },
                    ],
                    warnings: [
                        {
                            kind: "duplicate-control",
                            element: "input & input",
                            message: "2 search inputs visible simultaneously",
                        },
                    ],
                    screenshot: null,
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
        ],
    });
    assert.match(summary, /\[orphan-wrap\]/);
    assert.match(summary, /warning \[duplicate-control\]: input & input \(2 search inputs visible simultaneously\)/);
    assert.doesNotMatch(summary, /undefined/);
});

test("parseArguments supports positional targets, inline values, and new flags", () => {
    const urlOptions = parseArguments([
        "https://example.com",
        "--viewports=desktop,mobile",
        "--max-states=5",
        "--wait=150",
        "--no-screenshots",
    ]);
    assert.equal(urlOptions.url, "https://example.com");
    assert.equal(urlOptions.file, "");
    assert.deepEqual(urlOptions.viewports, [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.mobile]);
    assert.equal(urlOptions.maxStates, 5);
    assert.equal(urlOptions.waitMilliseconds, 150);
    assert.equal(urlOptions.noScreenshots, true);

    const fileOptions = parseArguments(["./index.html", "--version"]);
    assert.equal(fileOptions.file, "./index.html");
    assert.equal(fileOptions.version, true);
});

test("parseArguments rejects bad numeric values, empty viewports, flag-as-value, and invalid presets", () => {
    assert.throws(() => parseArguments(["--max-states", "abc"]), /Invalid value/);
    assert.throws(() => parseArguments(["--max-states", "-1"]), /Invalid value/);
    assert.throws(() => parseArguments(["--wait", "nope"]), /Invalid value/);
    assert.throws(() => parseArguments(["--viewports", ""]), /Missing value|Provide at least one/);
    assert.throws(() => parseArguments(["--viewports", " , "]), /Provide at least one viewport/);
    assert.throws(() => parseArguments(["--url", "--json"]), /Missing value for --url/);
    assert.throws(() => parseArguments(["--preset", "unknown"]), /Invalid preset/);
});

test("parseArguments supports multiple targets, presets, and ignore filters", () => {
    const options = parseArguments([
        "https://a.test",
        "./page.html",
        "--url",
        "https://b.test",
        "--preset",
        "app",
        "--ignore-rule",
        "orphan-wrap,tiny-target",
        "--ignore-rule=badge-pill-sprawl",
        "--ignore-url",
        "analytics.example/*",
    ]);
    assert.deepEqual(options.targets, [
        { url: "https://a.test" },
        { file: "./page.html" },
        { url: "https://b.test" },
    ]);
    assert.equal(options.url, "https://a.test");
    assert.equal(options.file, "./page.html");
    assert.equal(options.preset, "app");
    assert.deepEqual(options.viewports, PROBE_PRESETS.app.viewports);
    assert.equal(options.maxStates, PROBE_PRESETS.app.maxStates);
    assert.deepEqual(options.ignoreRules, ["orphan-wrap", "tiny-target", "badge-pill-sprawl"]);
    assert.deepEqual(options.ignoreUrls, ["analytics.example/*"]);
});

test("loadConfigFile and resolveCliOptions validate .louperc.json and apply CLI precedence", () => {
    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-cfg-"));
    try {
        const configPath = path.join(tempDirectory, ".louperc.json");
        fs.writeFileSync(
            configPath,
            JSON.stringify({
                preset: "strict",
                targets: ["https://site.test", "local.html"],
                maxStates: 4,
                ignore: {
                    rules: ["orphan-wrap"],
                    urls: ["cdn.example/*"],
                },
            }),
            "utf8"
        );
        const loaded = loadConfigFile(configPath);
        assert.equal(loaded.preset, "strict");
        assert.equal(loaded.maxStates, 4);
        assert.equal(loaded.targets[1].file, path.join(tempDirectory, "local.html"));
        assert.deepEqual(loaded.ignoreRules, ["orphan-wrap"]);
        assert.deepEqual(loaded.ignoreUrls, ["cdn.example/*"]);

        const resolved = resolveCliOptions(
            ["--max-states", "9", "--ignore-rule", "tiny-target"],
            tempDirectory
        );
        assert.equal(resolved.preset, "strict");
        assert.equal(resolved.strictWarnings, true);
        assert.equal(resolved.maxStates, 9);
        assert.deepEqual(resolved.ignoreRules, ["orphan-wrap", "tiny-target"]);
        assert.deepEqual(resolved.ignoreUrls, ["cdn.example/*"]);
        assert.equal(resolved.targets.length, 2);

        const bypassed = resolveCliOptions(["--no-config", "https://solo.test"], tempDirectory);
        assert.equal(bypassed.configPath, "");
        assert.equal(bypassed.targets.length, 1);

        const badConfigPath = path.join(tempDirectory, "bad.json");
        fs.writeFileSync(badConfigPath, JSON.stringify({ typoKey: true }), "utf8");
        assert.throws(() => loadConfigFile(badConfigPath), /Unknown config key "typoKey"/);
    } finally {
        fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
});

test("formatBatchSummary aggregates multiple targets cleanly", () => {
    const output = formatBatchSummary({
        passed: false,
        durationMs: 1450,
        totalFindings: 1,
        totalWarnings: 0,
        targets: [
            {
                url: "https://clean.test",
                durationMs: 500,
                totalFindings: 0,
                totalWarnings: 0,
                passed: true,
                viewports: [],
            },
            {
                url: "https://broken.test",
                durationMs: 950,
                totalFindings: 1,
                totalWarnings: 0,
                passed: false,
                viewports: [],
            },
        ],
    });
    assert.match(output, /loupe FAIL \(2 targets, 1 findings, 0 warnings\) in 1\.4s/);
    assert.match(output, /https:\/\/clean\.test/);
    assert.match(output, /https:\/\/broken\.test/);
});

test("parseArguments supports --format agent/json, --daemon, and rejects invalid formats", () => {
    const agentOptions = parseArguments(["https://example.com", "--format", "agent", "--daemon"]);
    assert.equal(agentOptions.format, "agent");
    assert.equal(agentOptions.asJson, false);
    assert.equal(agentOptions.daemon, true);

    const jsonOptions = parseArguments(["https://example.com", "--format=json"]);
    assert.equal(jsonOptions.format, "json");
    assert.equal(jsonOptions.asJson, true);

    assert.throws(() => parseArguments(["--format", "xml"]), /Invalid value "xml" for --format/);
});

test("formatAgentSummary collapses clean viewports, keeps fix hints, selectors, and truncation notices", () => {
    const manyFindings = Array.from({ length: 12 }, (_, index) => ({
        kind: "orphan-wrap",
        element: `div.row-${index}`,
        selector: `main > div.row-${index}`,
        box: { left: 10, top: 20 + index * 40, width: 320, height: 60 },
        message: `Row ${index} wrapped 1 orphan item`,
    }));
    const output = formatAgentSummary({
        url: "http://127.0.0.1:4173/",
        durationMs: 920,
        passed: false,
        totalFindings: 12,
        totalWarnings: 0,
        viewports: [
            {
                viewport: "desktop-1280x720",
                runtimeErrors: [],
                base: {
                    interactiveCount: 14,
                    findingsTotal: 0,
                    warningsTotal: 0,
                    findings: [],
                    warnings: [],
                    screenshot: null,
                    screenshotCrop: null,
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
            {
                viewport: "mobile-390x844",
                runtimeErrors: [],
                base: {
                    interactiveCount: 14,
                    findingsTotal: 12,
                    warningsTotal: 0,
                    findings: manyFindings,
                    warnings: [],
                    screenshot: "/tmp/overview.png",
                    screenshotCrop: "/tmp/overview-crop.png",
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
        ],
    });
    assert.match(output, /loupe FAIL \| http:\/\/127\.0\.0\.1:4173\/ \| 12 findings, 0 warnings \| 0\.9s/);
    assert.match(output, /ok: desktop-1280x720 \(14 interactive\)/);
    assert.match(output, /where: main > div\.row-0 @ \(10,20 320x60\)/);
    assert.match(output, /fix: Shorten labels, switch to balanced grid columns/);
    assert.match(output, /shots: crop=\/tmp\/overview-crop\.png overview=\/tmp\/overview\.png/);
    assert.match(output, /\(\+2 more findings; pass --format json for full payload\)/);

    const batchAgent = formatAgentBatchSummary({
        passed: false,
        durationMs: 1200,
        totalFindings: 1,
        totalWarnings: 0,
        targets: [
            { url: "https://a.test", durationMs: 400, totalFindings: 0, totalWarnings: 0, passed: true, viewports: [] },
            { url: "https://b.test", durationMs: 800, totalFindings: 1, totalWarnings: 0, passed: false, viewports: [] },
        ],
    });
    assert.match(batchAgent, /loupe FAIL \| 2 targets \| 1 findings, 0 warnings \| 1\.2s/);
});

test("formatSummary includes duration and truncation counts", () => {
    const manyFindings = Array.from({ length: 10 }, (_, index) => ({
        kind: "unlabeled-control",
        element: `button.btn-${index}`,
    }));
    const manyWarnings = Array.from({ length: 12 }, (_, index) => ({
        kind: "tiny-target",
        element: `a.link-${index}`,
        size: "12x12px",
    }));
    const manyErrors = Array.from({ length: 6 }, (_, index) => ({
        kind: "console-error",
        message: `Error ${index}`,
    }));
    const summary = formatSummary({
        url: "http://127.0.0.1:8080/",
        durationMs: 2340,
        passed: false,
        totalFindings: 16,
        totalWarnings: 12,
        viewports: [
            {
                viewport: "desktop-1280x720",
                runtimeErrors: manyErrors,
                base: {
                    interactiveCount: 12,
                    findingsTotal: 10,
                    warningsTotal: 12,
                    findings: manyFindings,
                    warnings: manyWarnings,
                    screenshot: null,
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
        ],
    });
    assert.match(summary, /loupe FAIL \(16 findings, 12 warnings\) in 2\.3s/);
    assert.match(summary, /a\.link-9/);
    assert.match(summary, /\.\.\. and 1 more runtime errors/);
    assert.match(summary, /\.\.\. and 2 more findings/);
    assert.match(summary, /\.\.\. and 2 more warnings/);
});

test("parseArguments supports --stress, --baseline, --save-baseline, and reflow/reflow-320 preset", () => {
    const options = parseArguments([
        "https://example.com",
        "--viewports",
        "desktop,reflow-320",
        "--stress",
        "--baseline",
        "base.json",
        "--save-baseline=next.json",
    ]);
    assert.deepEqual(options.viewports, [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.reflow]);
    assert.equal(options.stress, true);
    assert.equal(options.baselinePath, "base.json");
    assert.equal(options.saveBaselinePath, "next.json");

    const aliasOptions = parseArguments(["https://example.com", "--viewports=reflow"]);
    assert.deepEqual(aliasOptions.viewports, [VIEWPORT_PRESETS.reflow]);
});

test("resolveCliOptions resolves relative baseline paths and reads config stress/baseline keys", () => {
    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-p2-cfg-"));
    try {
        const configPath = path.join(tempDirectory, ".louperc.json");
        fs.writeFileSync(
            configPath,
            JSON.stringify({
                stress: true,
                baseline: "baselines/base.json",
                saveBaseline: "baselines/out.json",
            }),
            "utf8"
        );
        const fromConfig = resolveCliOptions(["https://site.test"], tempDirectory);
        assert.equal(fromConfig.stress, true);
        assert.equal(fromConfig.baselinePath, path.join(tempDirectory, "baselines", "base.json"));
        assert.equal(fromConfig.saveBaselinePath, path.join(tempDirectory, "baselines", "out.json"));

        const fromCli = resolveCliOptions(
            ["--no-config", "--baseline", "rel.json", "--save-baseline", "saved.json", "https://site.test"],
            tempDirectory
        );
        assert.equal(fromCli.baselinePath, path.join(tempDirectory, "rel.json"));
        assert.equal(fromCli.saveBaselinePath, path.join(tempDirectory, "saved.json"));
    } finally {
        fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
});

test("compareProbeWithBaseline detects new/resolved findings and chrome/button/pill bloat", () => {
    const baseline = {
        url: "http://127.0.0.1:4173/",
        durationMs: 200,
        totalFindings: 1,
        totalWarnings: 0,
        passed: false,
        viewports: [
            {
                viewport: "desktop-1280x720",
                runtimeErrors: [],
                base: {
                    interactiveCount: 4,
                    metrics: {
                        interactiveCount: 4,
                        buttonCount: 3,
                        pillCount: 1,
                        chromeHeightPx: 48,
                        chromeRatio: 0.06,
                        domElements: 40,
                        textWords: 50,
                    },
                    findingsTotal: 1,
                    warningsTotal: 0,
                    findings: [{ kind: "unlabeled-control", element: "button.old" }],
                    warnings: [],
                    screenshot: null,
                    screenshotCrop: null,
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
        ],
    };

    const unchanged = structuredClone(baseline);
    const sameDiff = compareProbeWithBaseline(unchanged, baseline);
    assert.equal(sameDiff.regressed, false);
    assert.equal(sameDiff.newFindingsCount, 0);
    assert.equal(sameDiff.unchangedFindingsCount, 1);
    assert.equal(sameDiff.bloatCount, 0);

    const bloated = structuredClone(baseline);
    bloated.viewports[0].base.findings = [{ kind: "horizontal-overflow", message: "Overflow 40px" }];
    bloated.viewports[0].base.metrics = {
        interactiveCount: 12,
        buttonCount: 9,
        pillCount: 6,
        chromeHeightPx: 96,
        chromeRatio: 0.13,
        domElements: 80,
        textWords: 60,
    };
    const bloatDiff = compareProbeWithBaseline(bloated, baseline, { baselinePath: "base.json" });
    assert.equal(bloatDiff.regressed, true);
    assert.equal(bloatDiff.newFindingsCount, 1);
    assert.equal(bloatDiff.resolvedFindingsCount, 1);
    assert.equal(bloatDiff.bloatCount, 3);

    const agentOut = formatAgentSummary({ ...bloated, stress: true, baseline: bloatDiff });
    assert.match(agentOut, /stress=1\.5x/);
    assert.match(agentOut, /baseline: REGRESSED/);
    assert.match(agentOut, /BLOAT chromeHeightPx/);
    assert.match(agentOut, /BLOAT buttonCount/);
    assert.match(agentOut, /BLOAT pillCount/);
    assert.match(agentOut, /NEW horizontal-overflow/);

    const textOut = formatSummary({ ...bloated, stress: true, baseline: bloatDiff });
    assert.match(textOut, /\[stress 1\.5x\]/);
    assert.match(textOut, /baseline: REGRESSED/);
    assert.match(textOut, /\[baseline-bloat\]/);
});

test("formatAgentSummary and formatSummary render dev-mode file:line source attribution", () => {
    const sample = {
        url: "http://127.0.0.1:5173/",
        durationMs: 320,
        passed: false,
        totalFindings: 1,
        totalWarnings: 0,
        viewports: [
            {
                viewport: "desktop-1280x720",
                runtimeErrors: [],
                base: {
                    interactiveCount: 2,
                    findingsTotal: 1,
                    warningsTotal: 0,
                    findings: [
                        {
                            kind: "unlabeled-control",
                            element: "button.icon",
                            selector: "header > button.icon",
                            source: "src/components/Topbar.tsx:42",
                            box: { left: 10, top: 8, width: 28, height: 28 },
                        },
                    ],
                    warnings: [],
                    screenshot: null,
                    screenshotCrop: null,
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
        ],
    };
    const agentOutput = formatAgentSummary(sample);
    assert.match(agentOutput, /where: src\/components\/Topbar\.tsx:42 \(header > button\.icon\) @ \(10,8 28x28\)/);
    const textOutput = formatSummary(sample);
    assert.match(textOutput, /\(src\/components\/Topbar\.tsx:42\)/);
});

test("createMcpHandler supports initialize, notifications, ping, tools/list, tools/call, and errors", async () => {
    const calls = [];
    const fakeResult = {
        url: "http://127.0.0.1:5173/",
        durationMs: 120,
        totalFindings: 1,
        totalWarnings: 0,
        passed: false,
        viewports: [
            {
                viewport: "desktop-1280x720",
                runtimeErrors: [],
                base: {
                    interactiveCount: 1,
                    findingsTotal: 1,
                    warningsTotal: 0,
                    findings: [{ kind: "unlabeled-control", element: "button" }],
                    warnings: [],
                    screenshot: null,
                    screenshotCrop: null,
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
        ],
    };
    const handler = createMcpHandler({
        cwd: os.tmpdir(),
        runProbeFn: async (payload) => {
            calls.push({ via: "direct", payload });
            return fakeResult;
        },
        runViaDaemonFn: async (payload, endpoint) => {
            calls.push({ via: "daemon", endpoint, payload });
            return fakeResult;
        },
        daemonControl: {
            status: async () => ({ running: false }),
            start: async () => ({ running: true, pid: 123 }),
            stop: async () => ({ stopped: true }),
        },
    });

    const init = await handler.handleMessage({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05" },
    });
    assert.equal(init.result.protocolVersion, "2024-11-05");
    assert.equal(init.result.serverInfo.name, "loupe");

    const notification = await handler.handleMessage({
        jsonrpc: "2.0",
        method: "notifications/initialized",
    });
    assert.equal(notification, null);

    const ping = await handler.handleMessage({ jsonrpc: "2.0", id: 2, method: "ping" });
    assert.deepEqual(ping.result, {});

    const toolList = await handler.handleMessage({ jsonrpc: "2.0", id: 3, method: "tools/list" });
    const toolNames = toolList.result.tools.map((tool) => tool.name);
    assert.deepEqual(toolNames, ["loupe_miss", "loupe_rules", "probe_ui", "diff_ui_baseline", "discover_routes", "vlm_handoff", "taste_bank", "loupe_daemon"]);

    const probeCall = await handler.handleMessage({
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "probe_ui", arguments: { url: "http://127.0.0.1:5173/" } },
    });
    assert.equal(probeCall.result.isError, false);
    assert.match(probeCall.result.content[0].text, /loupe FAIL/);
    assert.equal(calls[0].via, "daemon");

    const missingBaseline = await handler.handleMessage({
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "diff_ui_baseline", arguments: { url: "http://127.0.0.1:5173/" } },
    });
    assert.equal(missingBaseline.result.isError, true);
    assert.match(missingBaseline.result.content[0].text, /baselinePath/);

    const daemonCall = await handler.handleMessage({
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "loupe_daemon", arguments: { action: "status" } },
    });
    assert.equal(daemonCall.result.isError, false);
    assert.match(daemonCall.result.content[0].text, /"running":false/);

    const unknownMethod = await handler.handleMessage({ jsonrpc: "2.0", id: 7, method: "nope/method" });
    assert.equal(unknownMethod.error.code, -32601);
});

test("slopCopy flag, landing preset, and .louperc.json precedence", () => {
    assert.equal(parseArguments(["https://a.test"]).slopCopy, false);
    assert.equal(parseArguments(["https://a.test", "--preset", "default"]).slopCopy, false);
    assert.equal(parseArguments(["https://a.test", "--preset", "landing"]).slopCopy, true);
    assert.equal(parseArguments(["https://a.test", "--preset", "landing", "--no-slop-copy"]).slopCopy, false);
    assert.equal(parseArguments(["https://a.test", "--slop-copy"]).slopCopy, true);
    assert.equal(parseArguments(["https://a.test", "--infer-design"]).inferDesign, true);
    assert.equal(parseArguments(["https://a.test", "--infer-design", "--no-infer-design"]).inferDesign, false);

    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-slop-cfg-"));
    try {
        const configPath = path.join(tempDirectory, ".louperc.json");
        fs.writeFileSync(
            configPath,
            JSON.stringify({ targets: ["https://site.test"], slopCopy: true }),
            "utf8"
        );
        assert.equal(loadConfigFile(configPath).slopCopy, true);
        assert.equal(resolveCliOptions([], tempDirectory).slopCopy, true);
        assert.equal(resolveCliOptions(["--no-slop-copy"], tempDirectory).slopCopy, false);
    } finally {
        fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
});

test("a11y flag and .louperc.json precedence", () => {
    assert.equal(parseArguments(["https://a.test"]).a11y, false);
    assert.equal(parseArguments(["https://a.test", "--a11y"]).a11y, true);
    assert.equal(parseArguments(["https://a.test", "--a11y", "--no-a11y"]).a11y, false);

    const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-a11y-cfg-"));
    try {
        const configPath = path.join(tempDirectory, ".louperc.json");
        fs.writeFileSync(
            configPath,
            JSON.stringify({ targets: ["https://site.test"], a11y: true }),
            "utf8"
        );
        assert.equal(loadConfigFile(configPath).a11y, true);
        assert.equal(resolveCliOptions([], tempDirectory).a11y, true);
        assert.equal(resolveCliOptions(["--no-a11y"], tempDirectory).a11y, false);
    } finally {
        fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
});

test("CLI ergonomics: --crawl, optional --proof, --out, --storage-state, --header, and Did you mean hints", () => {
    assert.equal(parseArguments(["https://a.test", "--no-crawl", "--crawl"]).crawl, true);
    assert.equal(parseArguments(["https://a.test", "--out", "shots"]).screenshotsDirectory, "shots");

    const autoProof = resolveCliOptions(["https://a.test", "--proof"]);
    assert.ok(autoProof.proofDirectory.includes("loupe-proof-"), autoProof.proofDirectory);

    const proofWithOut = resolveCliOptions(["https://a.test", "--proof", "--out", "proof-custom"], os.tmpdir());
    assert.equal(proofWithOut.proofDirectory, path.resolve(os.tmpdir(), "proof-custom"));

    const proofBeforeUrl = resolveCliOptions(["--proof", "https://a.test"]);
    assert.equal(proofBeforeUrl.url, "https://a.test");
    assert.ok(proofBeforeUrl.proofDirectory.includes("loupe-proof-"));

    const authOptions = resolveCliOptions(
        ["https://a.test", "--storage-state", "auth.json", "--header", "Authorization: Bearer tok", "--header", "X-Test: 1"],
        os.tmpdir()
    );
    assert.equal(authOptions.storageStatePath, path.resolve(os.tmpdir(), "auth.json"));
    assert.deepEqual(authOptions.extraHTTPHeaders, { Authorization: "Bearer tok", "X-Test": "1" });

    assert.throws(() => parseArguments(["https://a.test", "--prooff"]), /Did you mean "--proof"\?/);
    assert.throws(() => parseArguments(["https://a.test", "--header", "badheader"]), /Expected "Key: Value"/);
});

test("formatGitHubSummary and formatSarifReport emit valid CI annotations and SARIF 2.1.0", () => {
    const sample = {
        url: "https://example.test",
        durationMs: 500,
        totalFindings: 1,
        totalWarnings: 1,
        passed: false,
        viewports: [
            {
                viewport: "desktop-1280x720",
                runtimeErrors: [],
                base: {
                    interactiveCount: 2,
                    findingsTotal: 1,
                    warningsTotal: 1,
                    findings: [
                        {
                            kind: "cramped-spacing",
                            element: "div.card",
                            selector: "div.card",
                            source: "src/Card.tsx:42",
                            cssRule: "styles.css:10 div.card { padding: 4px }",
                            message: "Tight padding",
                        },
                    ],
                    warnings: [
                        {
                            kind: "apca-contrast",
                            element: "p.note",
                            source: "src/Card.tsx:50",
                            message: "Low Lc 38",
                        },
                    ],
                    screenshot: null,
                    screenshotCrop: null,
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
        ],
    };

    const githubOut = formatGitHubSummary(sample);
    assert.match(githubOut, /::error file=src\/Card\.tsx,line=42,title=loupe \[cramped-spacing\]::/);
    assert.match(githubOut, /::warning file=src\/Card\.tsx,line=50,title=loupe \[apca-contrast\]::/);

    const batchOut = formatGitHubBatchSummary({
        passed: false,
        durationMs: 500,
        totalFindings: 1,
        totalWarnings: 1,
        targets: [sample],
    });
    assert.match(batchOut, /1 targets, 1 findings, 1 warnings/);

    const agentOut = formatAgentSummary(sample);
    assert.match(agentOut, /css: styles\.css:10 div\.card \{ padding: 4px \}/);

    const sarif = JSON.parse(formatSarifReport(sample));
    assert.equal(sarif.version, "2.1.0");
    assert.equal(sarif.runs[0].tool.driver.name, "loupe");
    assert.equal(sarif.runs[0].results.length, 2);
    assert.equal(sarif.runs[0].results[0].ruleId, "loupe/cramped-spacing");
    assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri, "src/Card.tsx");
    assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.region.startLine, 42);
});

test("writeLastRunReceipt atomically records findings, warnings, and batch results", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-receipt-"));
    const receiptPath = path.join(tempDir, "last-run.json");
    const previousValue = process.env.LOUPE_LAST_RUN_FILE;
    process.env.LOUPE_LAST_RUN_FILE = receiptPath;
    try {
        const writtenPath = writeLastRunReceipt({
            url: "http://127.0.0.1:5173/",
            passed: false,
            totalFindings: 2,
            totalWarnings: 1,
            viewports: [
                {
                    viewport: "desktop-1280x720",
                    runtimeErrors: [{ kind: "console-error", message: "boom" }],
                    base: {
                        findings: [{ kind: "overlap" }],
                        warnings: [{ kind: "vertical-align-drift" }],
                    },
                    deadControls: ["Retry"],
                    statesWithNewIssues: [{ state: "Menu", findings: [{ kind: "popover-covers-trigger" }] }],
                },
            ],
        });
        assert.equal(writtenPath, receiptPath);
        const single = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
        assert.equal(single.passed, false);
        assert.equal(single.totalFindings, 2);
        assert.equal(single.totalWarnings, 1);
        assert.deepEqual(
            single.findingKinds.sort(),
            ["console-error", "overlap", "popover-covers-trigger"]
        );
        assert.deepEqual(single.warningKinds.sort(), ["dead-control", "vertical-align-drift"]);
        assert.equal(typeof single.finishedAtMs, "number");

        writeLastRunReceipt({
            passed: true,
            totalFindings: 0,
            totalWarnings: 0,
            targets: [
                { url: "https://a.example", viewports: [] },
                { url: "https://b.example", viewports: [] },
            ],
        });
        const batch = JSON.parse(fs.readFileSync(receiptPath, "utf8"));
        assert.equal(batch.passed, true);
        assert.equal(batch.totalFindings, 0);
        assert.equal(batch.totalWarnings, 0);
        assert.equal(batch.url, "https://a.example, https://b.example");
        assert.deepEqual(batch.findingKinds, []);
        assert.deepEqual(batch.warningKinds, []);
    } finally {
        if (previousValue === undefined) {
            delete process.env.LOUPE_LAST_RUN_FILE;
        } else {
            process.env.LOUPE_LAST_RUN_FILE = previousValue;
        }
        fs.rmSync(tempDir, { recursive: true, force: true });
    }
});
