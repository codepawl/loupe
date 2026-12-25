const MAX_HOVER_CANDIDATES = 6;
const MAX_HOVER_WARNINGS = 2;

export async function checkHoverGeometryShift(page, viewport, ignoreRuleSet = new Set()) {
    if (!page || !viewport || viewport.touch || viewport.width < 768) {
        return [];
    }
    if (ignoreRuleSet && ignoreRuleSet.has("hover-geometry-shift")) {
        return [];
    }

    const candidates = await page
        .evaluate((maxItems) => {
            const isVisible = (element) => {
                if (!element || element.closest('[hidden], [aria-hidden="true"]')) {
                    return false;
                }
                const style = getComputedStyle(element);
                if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity || "1") < 0.1) {
                    return false;
                }
                const rect = element.getBoundingClientRect();
                return rect.width >= 160 && rect.height >= 24 && rect.height <= 88;
            };

            const isIgnored = (element) => {
                let current = element;
                while (current && current.nodeType === 1) {
                    const raw = current.getAttribute("data-loupe-ignore");
                    if (raw) {
                        const tokens = raw.toLowerCase().split(/[,\s]+/).filter(Boolean);
                        if (tokens.includes("*") || tokens.includes("all") || tokens.includes("hover-geometry-shift")) {
                            return true;
                        }
                    }
                    current = current.parentElement;
                }
                return false;
            };

            document.querySelectorAll("[data-loupe-hover-id]").forEach((node) => {
                node.removeAttribute("data-loupe-hover-id");
            });

            const viewportWidth = window.innerWidth;
            const viewportHeight = window.innerHeight;
            const nodes = document.querySelectorAll("button, a[href], [role='row'], [role='option'], [role='menuitem'], li, [class*='row'], [class*='Row']");
            const picked = [];
            const seenParents = new WeakMap();

            for (const element of nodes) {
                if (picked.length >= maxItems) {
                    break;
                }
                if (element.disabled || isIgnored(element) || !isVisible(element)) {
                    continue;
                }
                if (typeof element.getAnimations === "function" && element.getAnimations().some((animation) => animation.playState === "running")) {
                    continue;
                }
                const rect = element.getBoundingClientRect();
                if (rect.top < 0 || rect.bottom > viewportHeight || rect.left < 0 || rect.right > viewportWidth) {
                    continue;
                }
                const parent = element.parentElement;
                if (!parent || parent === document.body || parent === document.documentElement) {
                    continue;
                }
                const parentCount = seenParents.get(parent) || 0;
                if (parentCount >= 2) {
                    continue;
                }
                const wideSiblings = Array.from(parent.children).filter((child) => {
                    if (child === element) {
                        return false;
                    }
                    const childRect = child.getBoundingClientRect();
                    return childRect.width >= 160 && childRect.height >= 20;
                });
                if (wideSiblings.length < 1) {
                    continue;
                }
                const style = getComputedStyle(element);
                if (style.position === "fixed" || style.position === "sticky") {
                    continue;
                }
                const hoverId = String(picked.length + 1);
                element.setAttribute("data-loupe-hover-id", hoverId);
                seenParents.set(parent, parentCount + 1);

                const idPart = element.id ? `#${element.id}` : "";
                const clsPart =
                    typeof element.className === "string" && element.className.trim()
                        ? `.${element.className.trim().split(/\s+/).slice(0, 2).join(".")}`
                        : "";
                const label = (element.innerText || element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 32);
                picked.push({
                    hoverId,
                    element: `${element.tagName.toLowerCase()}${idPart}${clsPart}${label ? ` "${label}"` : ""}`,
                    centerX: Math.round(rect.left + rect.width / 2),
                    centerY: Math.round(rect.top + rect.height / 2),
                });
            }
            return picked;
        }, MAX_HOVER_CANDIDATES)
        .catch(() => []);

    if (!Array.isArray(candidates) || candidates.length === 0) {
        return [];
    }

    const warnings = [];
    const readSnapshot = async (hoverId) =>
        page
            .evaluate((id) => {
                const isClearColor = (color) =>
                    !color || color === "transparent" || /(,\s*0\)|\/\s*0\))$/.test(color);
                const hasBorder = (style) =>
                    (parseFloat(style.borderTopWidth) >= 1 && !isClearColor(style.borderTopColor)) ||
                    (parseFloat(style.borderLeftWidth) >= 1 && !isClearColor(style.borderLeftColor)) ||
                    (parseFloat(style.borderRightWidth) >= 1 && !isClearColor(style.borderRightColor));
                const element = document.querySelector(`[data-loupe-hover-id="${id}"]`);
                if (!element) {
                    return null;
                }
                const rect = element.getBoundingClientRect();
                const style = getComputedStyle(element);
                const hasSurface = !isClearColor(style.backgroundColor) || hasBorder(style);
                const parent = element.parentElement;
                const parentRect = parent ? parent.getBoundingClientRect() : rect;
                let siblingLeft = null;
                let siblingRight = null;
                let siblingMatchesParent = false;
                if (parent) {
                    for (const child of parent.children) {
                        if (child === element) {
                            continue;
                        }
                        const childRect = child.getBoundingClientRect();
                        if (childRect.width >= 160 && childRect.height >= 20) {
                            siblingLeft = childRect.left;
                            siblingRight = childRect.right;
                            const childStyle = getComputedStyle(child);
                            const childMarginLeft = parseFloat(childStyle.marginLeft) || 0;
                            const childMarginRight = parseFloat(childStyle.marginRight) || 0;
                            if (childMarginLeft >= 0 && childMarginRight >= 0) {
                                siblingMatchesParent = true;
                            }
                            break;
                        }
                    }
                }
                return {
                    left: rect.left,
                    right: rect.right,
                    width: rect.width,
                    hasSurface,
                    parentLeft: parentRect.left,
                    parentRight: parentRect.right,
                    siblingLeft,
                    siblingRight,
                    siblingMatchesParent,
                };
            }, hoverId)
            .catch(() => null);

    try {
        for (const candidate of candidates) {
            if (warnings.length >= MAX_HOVER_WARNINGS) {
                break;
            }
            const before = await readSnapshot(candidate.hoverId);
            if (!before) {
                continue;
            }
            await page.mouse.move(candidate.centerX, candidate.centerY).catch(() => {});
            await page
                .evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
                .catch(() => {});
            const after = await readSnapshot(candidate.hoverId);
            if (!after) {
                continue;
            }

            const layoutShifted = Math.abs(after.left - before.left) >= 3 || Math.abs(after.width - before.width) >= 4;
            const bleedsParent =
                !before.hasSurface &&
                after.hasSurface &&
                (after.left < before.parentLeft - 3 || after.right > before.parentRight + 3);
            const misalignedHoverSurface =
                !before.hasSurface &&
                after.hasSurface &&
                before.siblingMatchesParent &&
                before.siblingLeft !== null &&
                Math.abs(after.left - before.siblingLeft) >= 6;

            if (layoutShifted || bleedsParent || misalignedHoverSurface) {
                const reason = layoutShifted
                    ? `box shifted on hover (left ${Math.round(before.left)}px -> ${Math.round(after.left)}px, width ${Math.round(before.width)}px -> ${Math.round(after.width)}px)`
                    : bleedsParent
                      ? `hover surface extends beyond parent container edges (${Math.round(after.left)}..${Math.round(after.right)} vs parent ${Math.round(before.parentLeft)}..${Math.round(before.parentRight)})`
                      : `hover surface left edge (${Math.round(after.left)}px) misaligns with sibling (${Math.round(before.siblingLeft)}px)`;
                warnings.push({
                    kind: "hover-geometry-shift",
                    element: candidate.element,
                    message: `${candidate.element}: ${reason}`,
                });
            }
        }
    } finally {
        await page.mouse.move(0, 0).catch(() => {});
        await page
            .evaluate(() => {
                document.querySelectorAll("[data-loupe-hover-id]").forEach((node) => {
                    node.removeAttribute("data-loupe-hover-id");
                });
            })
            .catch(() => {});
    }

    return warnings;
}
