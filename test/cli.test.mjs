import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
    PROBE_PRESETS,
    VIEWPORT_PRESETS,
    formatAgentBatchSummary,
    formatAgentSummary,
    formatBatchSummary,
    formatFindingDetail,
    formatSummary,
    loadConfigFile,
    parseArguments,
    resolveCliOptions,
} from "../src/index.mjs";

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
        { name: "1024x640", width: 1024, height: 640 },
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
    const manyWarnings = Array.from({ length: 7 }, (_, index) => ({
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
        totalWarnings: 7,
        viewports: [
            {
                viewport: "desktop-1280x720",
                runtimeErrors: manyErrors,
                base: {
                    interactiveCount: 12,
                    findingsTotal: 10,
                    warningsTotal: 7,
                    findings: manyFindings,
                    warnings: manyWarnings,
                    screenshot: null,
                },
                deadControls: [],
                statesWithNewIssues: [],
            },
        ],
    });
    assert.match(summary, /loupe FAIL \(16 findings, 7 warnings\) in 2\.3s/);
    assert.match(summary, /\.\.\. and 1 more runtime errors/);
    assert.match(summary, /\.\.\. and 2 more findings/);
    assert.match(summary, /\.\.\. and 2 more warnings/);
});
