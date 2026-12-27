import { content } from "./pages.mjs";
import { chromium } from "playwright-core";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const [work, out, stage = "full"] = process.argv.slice(2);
const names = ["baseline", "rust", "sweep", "auto"];
const audit = {};
for (const name of names)
    audit[name] = (await import(pathToFileURL(join(work, "loupe-bench", name, "src/playwright-bridge.mjs")))).auditPage;
const browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-audio-output"],
});
const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
});
const rows = [];
const median = (values) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];
try {
    for (const n of stage === "smoke" ? [1000] : [1000, 2500, 5000, 10000]) {
        for (const [index, type] of ["text", "mixed", "dense"].entries()) {
            const pages = {};
            let reference;
            const result = { n, type, ms: {}, cold: {}, count: 0 };
            for (const name of names) {
                const page = await context.newPage();
                pages[name] = page;
                await page.setContent(content(type, n));
                await page.evaluate(() => document.fonts.ready);
                const [total, buttons] = await page.evaluate(() => [
                    document.body.querySelectorAll("*").length,
                    document.querySelectorAll("button,a").length,
                ]);
                assert.equal(total, n);
                result.count = buttons;
                result.ms[name] = [];
            }
            for (let round = 0; round <= (stage === "smoke" ? 1 : 5); round++) {
                for (let offset = 0; offset < names.length; offset++) {
                    const name = names[(offset + index + round) % names.length];
                    const page = pages[name];
                    await page.evaluate((i) => {
                        document.activeElement?.blur();
                        window.scrollTo(0, 0);
                        document.querySelector("#dim").textContent = "Pending " + i;
                    }, round);
                    const start = performance.now();
                    const { findings, warnings, passed } = await audit[name](page);
                    const ms = performance.now() - start;
                    const actual = { findings, warnings, passed };
                    if (!offset) {
                        reference = actual;
                        const kinds = new Set([...findings, ...warnings].map((item) => item.kind));
                        for (const kind of [
                            "overlap",
                            "click-intercepted",
                            "unlabeled-control",
                            "broken-anchor-link",
                            "contrast-check",
                            "tiny-target",
                            "crowded-targets",
                            "clipped-content",
                        ])
                            assert.ok(kinds.has(kind), kind);
                        assert.equal(
                            findings.find((item) => item.kind === "click-intercepted" && item.selector === "#play")
                                ?.hitTest?.during,
                            5,
                        );
                        result.kinds = [...kinds];
                    } else assert.deepEqual(actual, reference);
                    if (round) result.ms[name].push(ms);
                    else result.cold[name] = ms;
                }
            }
            for (const page of Object.values(pages)) await page.close();
            rows.push(result);
            writeFileSync(out, JSON.stringify(rows, null, 2));
            console.log(n, type, result.count, ...names.map((key) => median(result.ms[key]).toFixed(1)));
        }
    }
} finally {
    await browser.close();
}
