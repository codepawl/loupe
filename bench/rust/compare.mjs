import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { auditPage } from "../../src/playwright-bridge.mjs";
import { content } from "./pages.mjs";

const [previous, layoutscope, output, mode] = process.argv.slice(2);
const { auditPage: before } = await import(pathToFileURL(join(previous, "playwright-bridge.mjs")));
const { detectBrowserIssues } = await import(pathToFileURL(layoutscope));
const viewport = { width: 390, height: 844, isMobile: true, hasTouch: true, name: "mobile" };
const engines = { before, after: auditPage, layoutscope: (page) => detectBrowserIssues(page, viewport) };
const browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-audio-output"],
});
const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
});
const rows = [];
const names = Object.keys(engines);
const median = (times) => times.slice().sort((a, b) => a - b)[Math.floor(times.length / 2)];

function summarize(result) {
    return [...result.findings, ...(result.warnings ?? [])].map((item) => {
        if (item.ruleId) return [item.ruleId, item.evidence.selector, item.evidence.relatedSelector ?? ""];
        return [item.kind, item.selector ?? "", item.second ?? (item.selector ? "" : (item.element ?? ""))];
    });
}

async function reset(page, round) {
    await page.evaluate((i) => {
        document.body.tabIndex = -1;
        document.body.focus({ preventScroll: true });
        document.body.blur();
        document.body.removeAttribute("tabindex");
        window.scrollTo(0, 0);
        document.querySelector("#dim").textContent = "Pending " + i;
    }, round);
}

async function repair(page) {
    await page.evaluate(() => {
        document.querySelector("#pay").style.marginLeft = "0";
        document.querySelector("#cover").style.pointerEvents = "none";
        document.querySelector("#clip").style.width = "auto";
        document.querySelector("#dim").style.color = "black";
        document.querySelector("#empty").setAttribute("aria-label", "More");
        for (const el of document.querySelectorAll("#tiny,#twin")) {
            el.style.width = "44px";
            el.style.height = "44px";
        }
        const link = document.querySelector("a");
        link.href = "#play";
        link.style.display = "inline-block";
        link.style.height = "32px";
    });
}

async function measure(type, n) {
    const page = await context.newPage();
    await page.setContent(content(type, n));
    await page.evaluate(() => document.fonts.ready);
    const [total, count] = await page.evaluate(() => [
        document.body.querySelectorAll("*").length,
        document.querySelectorAll("button,a").length,
    ]);
    assert.equal(total, n);
    const row = { type, n, count, cold: {}, ms: { before: [], after: [], layoutscope: [] }, issues: {}, repaired: {} };
    const rounds = mode === "smoke" ? 1 : 5;
    for (let round = 0; round <= rounds + 1; round++) {
        const clean = round === rounds + 1;
        if (clean) await repair(page);
        let reference;
        for (let i = 0; i < names.length; i++) {
            const name = names[(rows.length + round + i) % names.length];
            await reset(page, round);
            const start = performance.now();
            const report = await engines[name](page);
            const elapsed = performance.now() - start;
            const issues = summarize(report);
            if (clean) row.repaired[name] = issues;
            else if (!round) {
                row.cold[name] = elapsed;
                row.issues[name] = issues;
            } else {
                row.ms[name].push(elapsed);
                assert.deepEqual(issues, row.issues[name]);
            }
            if (name === "layoutscope") continue;
            const { findings, warnings, passed } = report;
            const result = { findings, warnings, passed };
            if (reference) assert.deepEqual(result, reference);
            reference = result;
            if (!clean) {
                assert.equal(
                    findings.find((x) => x.kind === "click-intercepted" && x.selector === "#play")?.hitTest?.during,
                    5,
                );
                for (const [kind, selector] of [
                    ["overlap", "#back"],
                    ["contrast-check", "#dim"],
                    ["clipped-content", "#clip"],
                    ["tiny-target", "#tiny"],
                    ["tiny-target", "#twin"],
                    ["broken-anchor-link", "a"],
                    ["unlabeled-control", "#empty"],
                ]) {
                    assert.ok(
                        issues.some(([rule, target]) => rule === kind && target === selector),
                        kind,
                    );
                }
                assert.ok(
                    issues.some(
                        ([k, , text]) => k === "crowded-targets" && text.includes("#tiny") && text.includes("#twin"),
                    ),
                );
            }
        }
    }
    await page.close();
    rows.push(row);
    writeFileSync(output, JSON.stringify(rows, null, 2));
    console.log(n, type, ...names.map((name) => median(row.ms[name]).toFixed(1)));
}

try {
    for (const n of mode === "smoke" ? [1000] : [1000, 2500, 5000, 10000]) {
        for (const type of ["text", "mixed", "dense"]) await measure(type, n);
    }
} finally {
    await browser.close();
}
