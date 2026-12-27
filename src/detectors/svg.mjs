export function inspectIcons(ctx, report) {
    const { getStyle, getRect, parseRgba, compositeEffectiveBackground, contrastRatio } = ctx;
    const icons = [];
    for (const svg of ctx.lookup("svg")) {
        if (icons.length >= 40) break;
        if (svg.ownerSVGElement || svg.closest("a[rel=home], [data-logo], [hidden], [inert]")) continue;
        const host = svg.closest('button, a[href], [role="button"], [role="tab"]') || svg.parentElement;
        if (!host || (!host.matches('button,a[href],[role=button],[role=tab]') && !ctx.directText(host).trim())) continue;
        if (ctx.activeModal && !ctx.activeModal.contains(svg)) continue;
        const rect = getRect(svg);
        if (rect.width < 10 || rect.height < 10 || rect.width > 48 || rect.height > 48 ||
            rect.bottom <= 0 || rect.top >= innerHeight || rect.right <= 0 || rect.left >= innerWidth) continue;
        const style = getStyle(svg);
        if (!ctx.isVisible(host) || style.visibility !== "visible" || Number(style.opacity) < 0.35 || style.filter !== "none" ||
            style.mixBlendMode !== "normal" || svg.querySelector("mask,linearGradient,radialGradient,clipPath,image,text,foreignObject,use")) continue;
        const shapes = svg.querySelectorAll("path,rect,circle,line,ellipse,polyline,polygon");
        if (!shapes.length || shapes.length > 12) continue;
        const colors = new Set();
        let ambiguous = false;
        for (const shape of shapes) {
            const paint = getStyle(shape);
            if (paint.display === "none" || paint.visibility !== "visible" || +paint.opacity < .35) continue;
            if (paint.filter !== "none" || paint.mixBlendMode !== "normal" || shape.closest("defs")) ambiguous = true;
            if (shape.localName !== "line" && paint.fill !== "none" && +paint.fillOpacity > 0) colors.add(paint.fill);
            if (paint.stroke !== "none" && parseFloat(paint.strokeWidth) > 0 && +paint.strokeOpacity > 0) colors.add(paint.stroke);
        }
        if (ambiguous || colors.size !== 1) continue;
        const ink = parseRgba([...colors][0]);
        if (!ink || ink[3] < .35) continue;
        icons.push({ svg, host, rect, ink, background: compositeEffectiveBackground(svg), style });
    }
    for (const { svg, host, rect, ink, background, style } of icons) {
        if (background && !host.matches(":disabled,[aria-disabled=true]")) {
            const ratio = contrastRatio(ink, background);
            if (ratio < 2.5) report(host, "invisible-icon", "Icon has very low contrast against its background",
                "contrastRatio", ratio, ratio < 1.6 ? 1.6 : 2.5, ratio < 1.6 ? "finding" : "warning");
        }
        const vb = svg.viewBox.baseVal;
        if (vb.width && vb.height && style.overflow !== "visible" && svg.getBBox) {
            const b = svg.getBBox();
            const excess = Math.max((vb.x - b.x) / vb.width, (vb.y - b.y) / vb.height,
                (b.x + b.width - vb.x - vb.width) / vb.width, (b.y + b.height - vb.y - vb.height) / vb.height);
            if (excess > .06) report(host, "svg-viewbox-clipped", "Icon geometry extends outside the viewBox",
                "overflowFraction", excess, .06, "finding");
        }
        if (!host.matches('button,[role="button"]') || host.textContent.trim() || host.querySelectorAll("svg").length !== 1) continue;
        const box = getRect(host);
        if (Math.abs(box.width - box.height) > 1 || box.width < 24 || box.width > 56) continue;
        const distance = Math.max(Math.abs(rect.left + rect.right - box.left - box.right),
            Math.abs(rect.top + rect.bottom - box.top - box.bottom)) / 2;
        const threshold = Math.max(3, box.width * .12);
        if (distance >= threshold) report(host, "icon-off-center", "Icon sits off center in a square button",
            "offsetPx", distance, threshold);
    }
}
