import assert from "node:assert/strict";
import test from "node:test";
import { VIEWPORT_PRESETS, formatFindingDetail, formatSummary, parseArguments } from "../src/index.mjs";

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

test("parseArguments rejects bad numeric values, empty viewports, flag-as-value, and extra targets", () => {
    assert.throws(() => parseArguments(["--max-states", "abc"]), /Invalid value/);
    assert.throws(() => parseArguments(["--max-states", "-1"]), /Invalid value/);
    assert.throws(() => parseArguments(["--wait", "nope"]), /Invalid value/);
    assert.throws(() => parseArguments(["--viewports", ""]), /Missing value|Provide at least one/);
    assert.throws(() => parseArguments(["--viewports", " , "]), /Provide at least one viewport/);
    assert.throws(() => parseArguments(["--url", "--json"]), /Missing value for --url/);
    assert.throws(() => parseArguments(["https://a.test", "https://b.test"]), /extra target/);
    assert.throws(() => parseArguments(["--url", "https://a.test", "--file", "index.html"]), /Target already set/);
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
