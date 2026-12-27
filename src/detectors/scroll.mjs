// Run after other reads. Scroll invalidates every cached viewport rectangle.
export function inspectScroll(ctx, report) {
    if (!ctx.pageScrollsVertically || !ctx.anchored.length || ctx.activeModal || ctx.evalOptions.scope) return;
    const bars = ctx.anchored.filter(element => {
        const r = ctx.getRect(element);
        return r.width >= innerWidth * .45 && r.height >= 20 && r.height <= innerHeight * .45 &&
            ctx.getStyle(element).pointerEvents !== "none";
    }).slice(0, 16);
    if (!bars.length) return;
    const origin = [scrollX, scrollY];
    const max = document.scrollingElement.scrollHeight - innerHeight;
    const move = y => window.scrollTo({ left: origin[0], top: y, behavior: "instant" });
    const seen = new Set();
    try {
        if (location.hash.length > 1) {
            const target = document.getElementById(location.hash.slice(1));
            const r = target?.getBoundingClientRect();
            if (r && r.top >= -1 && r.top < innerHeight && r.width && r.height) {
                const top = document.elementFromPoint(r.left + r.width / 2, r.top + 2);
                const bar = bars.find(element => element.contains(top) && !element.contains(target));
                if (bar) report(target, "anchor-occluded", "Sticky bar covers the anchor destination",
                    "coveredPx", bar.getBoundingClientRect().bottom - r.top, 2, "finding", "anchor");
            }
        }
        for (const y of [max / 2, max]) {
            move(y);
            if (Math.abs(scrollY - y) > 2) continue;
            const boxes = bars.map(element => element.getBoundingClientRect());
            for (let i = 0; i < bars.length; i++) {
                const a = boxes[i];
                if (a.bottom < 0 || a.top > innerHeight) continue;
                for (let j = 0; j < i; j++) {
                    const b = boxes[j];
                    if (bars[i].contains(bars[j]) || bars[j].contains(bars[i]) || seen.has(i + ":" + j)) continue;
                    const h = Math.min(innerHeight, a.bottom, b.bottom) - Math.max(0, a.top, b.top);
                    if (h >= 8 && Math.min(a.right, b.right) - Math.max(a.left, b.left) >= 32) {
                        report(bars[i], "sticky-collision", "Sticky bars overlap after scrolling",
                            "overlapPx", h, 8, "finding", y === max ? "bottom" : "middle");
                        seen.add(i + ":" + j);
                    }
                }
                if (y !== max || a.bottom < innerHeight - 2 || a.top < innerHeight / 2) continue;
                for (const target of ctx.interactive) {
                    if (bars[i].contains(target) || ctx.isFixedOrStickyOverlay(target)) continue;
                    const r = target.getBoundingClientRect();
                    if (ctx.isScrolledOutsideScrollContainer(target, r) || r.top + .1 * r.height < a.top - 1 || r.bottom > innerHeight + 1 || r.left < a.left || r.right > a.right) continue;
                    let movable = false;
                    for (let ancestor = target.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
                        if (/auto|scroll/.test(ctx.getStyle(ancestor).overflowY) && ancestor.scrollHeight - ancestor.scrollTop - ancestor.clientHeight > 1) movable = true;
                    }
                    if (!movable && [.15,.5,.85].every(v => bars[i].contains(document.elementFromPoint(r.left + r.width * v, r.top + r.height / 2)))) {
                        report(target, "bottom-bar-permanent-occlusion", "Bottom bar blocks the control at the end of the page",
                            "blockedSamples", 3, 3, "finding", "bottom");
                    }
                }
            }
        }
    } finally {
        move(origin[1]);
    }
}
