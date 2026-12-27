import { inspectPageState } from "./inspect.mjs";
import { findingSignature } from "./diff.mjs";

// Never type into the caller's page. Bootstrap a disposable copy without
// cookies or stored credentials, then cut network access before any edits.
export async function probeInputs(browser, url, viewport) {
    const origin = new URL(url).origin;
    const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        serviceWorkers: "block", acceptDownloads: false,
    });
    try {
        let offline = false;
        await context.routeWebSocket("**/*", socket => socket.close());
        await context.route("**/*", route => {
            const request = route.request();
            if (offline || request.method() !== "GET" || new URL(request.url()).origin !== origin) return route.abort();
            return route.continue();
        });
        const page = await context.newPage();
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 10000 });
        await context.setOffline(true);
        offline = true;
        const fields = page.locator('input:not([type]),input[type=text],input[type=search],textarea');
        const seen = new Set();
        const report = { findings: [], warnings: [] };
        for (const state of ["base", "typed", "cleared"]) {
            if (state !== "base") {
                for (const field of (await fields.all()).slice(0, 4)) {
                    if (!await field.evaluate(element => !element.form && !element.disabled && !element.readOnly &&
                        !element.closest('[hidden],[inert],[aria-hidden=true]') && element.getBoundingClientRect().width > 0 &&
                        !/password|secret|token|payment|credit|delete|auth/i.test([element.name,element.id,element.autocomplete].join(" ")))) continue;
                    await field.fill(state === "typed" ? "Sample long field value" : "", { timeout: 800 });
                }
                await page.waitForTimeout(100);
            }
            const result = await inspectPageState(page, { state });
            for (const key of ["findings", "warnings"]) {
                for (const item of result[key]) {
                    const signature = findingSignature(item);
                    if (state !== "base" && !seen.has(signature)) report[key].push({ ...item, state });
                    seen.add(signature);
                }
            }
        }
        return report;
    } finally {
        await context.close();
    }
}
