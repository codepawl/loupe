import { checkFocusVisibility } from "./focus.mjs";
import { runDualCapturePixelContrast, collectPixelTargets } from "./pixel-contrast.mjs";

export function capturePanels(deep) {
    const previous = deep ? new WeakSet([...document.querySelectorAll("h1,h2,h3,h4,p,a,button,span,label,li")]
        .filter(element => element.getClientRects().length)) : null;
    const scrollable = () => document.documentElement.scrollHeight > innerHeight + 2 &&
        ![document.body, document.documentElement].some(element =>
            /hidden|clip/.test(getComputedStyle(element).overflowY) || getComputedStyle(element).position === "fixed");
    const visible = () => [...document.querySelectorAll('aside,div,section,[role="dialog"],dialog[open]')].filter(node => {
        const style = getComputedStyle(node);
        if (style.position !== "fixed" || style.visibility !== "visible" || +style.opacity === 0) return false;
        const r = node.getBoundingClientRect();
        return r.width >= 200 && r.height >= 240 && r.right > 5 && r.left < innerWidth - 5 &&
            r.top < innerHeight && r.bottom > 0 && (r.left <= 8 || r.right >= innerWidth - 8) &&
            node.querySelector('button,input,a[href],[role="button"]');
    });
    const existing = new Set(visible());
    const before = scrollable();
    const opened = () => visible().find(element => !existing.has(element));
    return { opened, previous, locked: () => before && !scrollable() && !opened() && document.documentElement.scrollHeight > innerHeight + 2 };
}

export async function deepState(page, state, ignore, pixels, panels) {
    if (pixels && !ignore.has("pixel-contrast")) {
        const targets = await page.evaluate(collectPixelTargets, { max: 2, panels });
        const result = await runDualCapturePixelContrast(page, ignore, targets);
        state.findings.push(...result.findings);
        state.warnings.push(...result.warnings);
        state.highlightBoxes.push(...result.highlightBoxes);
    }
    const focus = await checkFocusVisibility(page, 3);
    state.warnings.push(...focus);
    state.findings.push(...(focus.obscuredFindings || []));
}

export async function checkLoading(page) {
    return page.evaluate(async () => {
        const pending = () => {
            const main = document.querySelector('main,[role=main]');
            if (!main || main.innerText.trim().length >= 40) return false;
            return [...main.querySelectorAll('[data-skeleton],[class*=skeleton i],[class*=shimmer i],[class*=spinner i],[role=progressbar], [aria-busy=true]')].some(element => {
                if (element.closest('[hidden],[data-loupe-ignore~="stuck-loading-state"],[data-loupe-ignore="*"]')) return false;
                const r = element.getBoundingClientRect();
                const style = getComputedStyle(element);
                return r.width >= 20 && r.height >= 20 && r.top < innerHeight && r.bottom > 0 &&
                    style.visibility === "visible" && +style.opacity > 0;
            });
        };
        if (!pending()) return null;
        await new Promise(resolve => setTimeout(resolve, 600));
        if (!pending()) return null;
        return {
            kind: "stuck-loading-state", element: "main", message: "Loading UI remains 600 ms after settling",
            evidence: { schemaVersion: 1, state: "settled", metric: "graceMs", value: 600, threshold: 600, viewport: [innerWidth, innerHeight] },
        };
    });
}
