import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { collectSearchRoots, launchBrowser, loadPlaywright } from "../src/browser.mjs";
import { runProbe } from "../src/probe.mjs";
import { BROKEN_FIXTURES, CLEAN_FIXTURES } from "./fixtures.mjs";

function percentile(values, fraction) {
    if (values.length === 0) {
        return 0;
    }
    const sorted = [...values].sort((first, second) => first - second);
    const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1));
    return sorted[index];
}

function collectKinds(probeResult) {
    const findingKinds = new Set();
    const warningKinds = new Set();
    for (const viewportReport of probeResult.viewports) {
        for (const finding of viewportReport.base.findings) {
            findingKinds.add(finding.kind);
        }
        for (const warning of viewportReport.base.warnings) {
            warningKinds.add(warning.kind);
        }
        for (const state of viewportReport.statesWithNewIssues) {
            for (const finding of state.findings || []) {
                findingKinds.add(finding.kind);
            }
        }
    }
    return { findingKinds, warningKinds };
}

async function runFixture(browser, tempRoot, fixture) {
    const fixtureDirectory = path.join(tempRoot, fixture.name);
    fs.mkdirSync(fixtureDirectory, { recursive: true });
    const htmlPath = path.join(fixtureDirectory, "index.html");
    fs.writeFileSync(htmlPath, fixture.html, "utf8");
    return runProbe({
        file: htmlPath,
        browser,
        viewports: fixture.viewports,
        crawl: fixture.crawl,
        stress: Boolean(fixture.stress),
        slopCopy: Boolean(fixture.slopCopy),
        a11y: Boolean(fixture.a11y),
        waitMilliseconds: fixture.waitMilliseconds ?? (fixture.name === "broken-media-and-copy" ? 80 : 0),
        noScreenshots: true,
    });
}

async function main() {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-bench-"));
    const playwright = loadPlaywright(collectSearchRoots(process.cwd()));
    const browser = await launchBrowser(playwright);
    const durations = [];
    let cleanFalsePositives = 0;
    let cleanWarningsTotal = 0;
    let matchedExpected = 0;
    let totalExpected = 0;
    let truePositiveFixtures = 0;
    const failures = [];

    try {
        console.log(`=== loupe-bench (${CLEAN_FIXTURES.length} clean + ${BROKEN_FIXTURES.length} broken) ===`);
        for (const fixture of CLEAN_FIXTURES) {
            const result = await runFixture(browser, tempRoot, fixture);
            durations.push(result.durationMs);
            cleanWarningsTotal += result.totalWarnings;
            if (result.totalFindings > 0) {
                cleanFalsePositives += 1;
                const { findingKinds } = collectKinds(result);
                failures.push(`CLEAN FP ${fixture.name}: findings=[${[...findingKinds].join(", ")}]`);
            }
            console.log(
                `  [clean]  ${fixture.name.padEnd(24)} ${result.totalFindings === 0 ? "PASS" : "FP  "} (${result.totalFindings}F, ${result.totalWarnings}W) ${result.durationMs}ms`
            );
        }

        for (const fixture of BROKEN_FIXTURES) {
            const result = await runFixture(browser, tempRoot, fixture);
            durations.push(result.durationMs);
            const { findingKinds, warningKinds } = collectKinds(result);
            const expectedF = fixture.expectedFindings || [];
            const expectedW = fixture.expectedWarnings || [];
            const missingF = expectedF.filter((kind) => !findingKinds.has(kind));
            const missingW = expectedW.filter((kind) => !warningKinds.has(kind));
            const fixtureExpected = expectedF.length + expectedW.length;
            const fixtureMatched = fixtureExpected - missingF.length - missingW.length;
            totalExpected += fixtureExpected;
            matchedExpected += fixtureMatched;
            if ((expectedF.length > 0 && missingF.length < expectedF.length) || (expectedF.length === 0 && expectedW.length > 0 && missingW.length === 0)) {
                truePositiveFixtures += 1;
            }
            if (missingF.length > 0 || missingW.length > 0) {
                failures.push(
                    `BROKEN MISS ${fixture.name}: missingF=[${missingF.join(", ")}] missingW=[${missingW.join(", ")}]`
                );
            }
            console.log(
                `  [broken] ${fixture.name.padEnd(24)} ${missingF.length === 0 && missingW.length === 0 ? "HIT " : "MISS"} (${fixtureMatched}/${fixtureExpected}) ${result.durationMs}ms`
            );
        }
    } finally {
        await browser.close();
        fs.rmSync(tempRoot, { recursive: true, force: true });
    }

    const precision = truePositiveFixtures + cleanFalsePositives === 0
        ? 1
        : truePositiveFixtures / (truePositiveFixtures + cleanFalsePositives);
    const recall = totalExpected === 0 ? 1 : matchedExpected / totalExpected;
    const fpRate = cleanFalsePositives / CLEAN_FIXTURES.length;
    const p50 = percentile(durations, 0.5);
    const p95 = percentile(durations, 0.95);

    console.log("");
    console.log(
        `Summary: precision=${(precision * 100).toFixed(1)}% (clean FP rate=${(fpRate * 100).toFixed(1)}%, clean warnings=${cleanWarningsTotal}) recall=${matchedExpected}/${totalExpected} (${(recall * 100).toFixed(1)}%) p50=${p50}ms p95=${p95}ms`
    );
    if (failures.length > 0) {
        for (const failure of failures) {
            console.error(`  FAIL: ${failure}`);
        }
    }
    if (precision < 0.95 || recall < 1) {
        process.exitCode = 1;
    }
}

await main();
