export function inspectTheme(ctx, report) {
    if (!ctx.metricsState.darkSurface) return;
    for (const element of ctx.select('input,textarea,select,article,section,aside,dialog,div,[role=menu],[role=listbox]')) {
        if (element.closest('[data-theme="light"],[role=button],button,a,picture,figure,[data-inverted]')) continue;
        const style = ctx.getStyle(element);
        const bg = ctx.parseRgba(style.backgroundColor);
        if (!bg || bg[3] < .95 || ctx.relativeLuminance(bg) < .89 || style.backgroundImage !== "none") continue;
        const parent = ctx.compositeEffectiveBackground(element.parentElement);
        if (!parent || ctx.relativeLuminance(parent) > .18) continue;
        const input = element.matches("input,select,textarea");
        const box = ctx.getRect(element);
        if (!input && (box.width < 120 || box.height < 64 || element.querySelector("img,video,canvas,iframe"))) continue;
        if (!input && !element.textContent.trim()) continue;
        report(element, input ? "dark-mode-white-input" : "dark-mode-white-island",
            "Bright surface inside a dark theme", "backgroundLuminance", ctx.relativeLuminance(bg), .89);
    }
}
