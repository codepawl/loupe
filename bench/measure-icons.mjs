import { chromium } from "playwright-core";
import { createInspectContext } from "../src/detectors/context.mjs";
import { inspectIcons } from "../src/detectors/svg.mjs";
import { createReporter } from "../src/detectors/evidence.mjs";

// Measure the detector itself with fresh per-scan style and rect caches.
// Exclude context construction, page load and the Playwright round trip.
const measure = new Function(`
    const context = ${createInspectContext.toString()};
    const reporter = ${createReporter.toString()};
    const inspect = ${inspectIcons.toString()};
    const durations = [];
    for (let i = 0; i < 55; i++) {
        const ctx = context({});
        const start = performance.now();
        inspect(ctx, reporter(ctx));
        const elapsed = performance.now() - start;
        if (ctx.findings.length !== 1) throw Error("Expected one invisible icon");
        if (i >= 5) durations.push(elapsed);
    }
    durations.sort((a,b) => a-b);
    return { median: durations[24], p95: durations[47] };
`);
const browser = await chromium.launch({
    channel: "chrome",
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-audio-output"],
});
try {
    const page = await browser.newPage();
    for (const count of [120, 1000]) {
        const button = '<button style="background:white"><svg width="24" height="24" viewBox="0 0 24 24">' +
            '<rect width="20" height="20" fill="black"/></svg></button>';
        await page.setContent(button.replace("black", "white") + button.repeat(count - 1));
        console.log(count, await page.evaluate(measure));
    }
} finally {
    await browser.close();
}
