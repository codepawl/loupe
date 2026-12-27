import { decodePngBuffer, relativeLuminance, contrastRatio } from "./pixel-contrast.mjs";

// Compare painted pixels with the very same area without the icon. Keep
// handles in the page so restoration never targets a replacement element.
export async function checkGradientIcons(page, panels = null) {
    const probe = await page.evaluateHandle(snapshot => {
        const icons = [];
        for (const svg of document.querySelectorAll('button svg,[role="button"] svg')) {
            if (icons.length === 3) break;
            const host = svg.closest('button,[role="button"]');
            if (snapshot?.previous.has(host) || host.matches(":disabled,[aria-disabled=true]") ||
                svg.closest('[data-loupe-ignore*="invisible-icon"],[data-loupe-ignore="*"]')) continue;
            const r = svg.getBoundingClientRect();
            if (r.width < 10 || r.width > 48 || r.height < 10 || r.height > 48 ||
                r.left < 0 || r.top < 0 || r.bottom > innerHeight || r.right > innerWidth ||
                !host.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) continue;
            if (!svg.querySelector("linearGradient,radialGradient") && !getComputedStyle(host).backgroundImage.includes("gradient(")) continue;
            icons.push({ svg, rect: [r.left,r.top,r.right,r.bottom], original: svg.getAttribute("style") });
        }
        return {
            rects: icons.map(icon => icon.rect),
            hide: () => icons.forEach(({svg}) => svg.setAttribute("style", (svg.getAttribute("style") || "") + ";visibility:hidden!important")),
            restore: () => icons.forEach(({svg,original}) => {
                if (original === null) svg.removeAttribute("style");
                else svg.setAttribute("style", original);
            }),
        };
    }, panels);
    try {
        const rects = await probe.evaluate(probeState => probeState.rects);
        if (!rects.length) return [];
        const capture = async () => decodePngBuffer(await page.screenshot({ scale: "css" }));
        const before = await capture();
        let after;
        try {
            await probe.evaluate(probeState => probeState.hide());
            after = await capture();
        } finally {
            await probe.evaluate(probeState => probeState.restore());
        }
        if (before.width !== after.width || before.height !== after.height) return [];
        const warnings = [];
        for (const [left,top,right,bottom] of rects) {
            let peak = 1;
            for (let y = Math.floor(top); y < bottom; y++) {
                for (let x = Math.floor(left); x < right; x++) {
                    const offset = 4 * (y * before.width + x);
                    const luminance = png => relativeLuminance(png.rgba.subarray(offset, offset + 3));
                    peak = Math.max(peak, contrastRatio(luminance(before), luminance(after)));
                }
            }
            if (peak < 1.6) warnings.push({
                kind: "invisible-icon", element: "svg", message: "Gradient icon has little visible contrast",
                box: { left, top, width: right - left, height: bottom - top },
                evidence: { schemaVersion: 1, state: panels ? "opened" : "base", metric: "peakContrast",
                    value: +peak.toFixed(3), threshold: 1.6, viewport: [before.width, before.height] },
            });
        }
        return warnings;
    } finally {
        await probe.dispose();
    }
}
