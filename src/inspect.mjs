export async function inspectPageState(page) {
    return page.evaluate(() => {
        const isVisible = (element) => {
            if (element.closest('[hidden], [hidden="until-found"], [aria-hidden="true"]')) {
                return false;
            }
            const style = getComputedStyle(element);
            if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
                return false;
            }
            const box = element.getBoundingClientRect();
            return box.width > 1 && box.height > 1;
        };

        const isClippedByAncestor = (element, pointX, pointY) => {
            for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
                const style = getComputedStyle(ancestor);
                if (style.overflowX !== "visible" || style.overflowY !== "visible") {
                    const box = ancestor.getBoundingClientRect();
                    if (pointX < box.left || pointX > box.right || pointY < box.top || pointY > box.bottom) {
                        return true;
                    }
                }
            }
            return false;
        };

        const isScrolledOutsideScrollContainer = (element, box) => {
            for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
                const style = getComputedStyle(ancestor);
                const scrolls = /auto|scroll/.test(style.overflowX + style.overflowY);
                if (scrolls && (ancestor.scrollHeight > ancestor.clientHeight + 2 || ancestor.scrollWidth > ancestor.clientWidth + 2)) {
                    const ancestorBox = ancestor.getBoundingClientRect();
                    if (
                        box.bottom > ancestorBox.bottom + 1 ||
                        box.top < ancestorBox.top - 1 ||
                        box.right > ancestorBox.right + 1 ||
                        box.left < ancestorBox.left - 1
                    ) {
                        return true;
                    }
                }
            }
            return false;
        };

        const describeElement = (element) => {
            const idPart = element.id ? `#${element.id}` : "";
            const classPart = [...element.classList].slice(0, 2).join(".");
            const rawLabel = element.getAttribute("aria-label") || element.getAttribute("title") || element.textContent || "";
            const label = rawLabel.trim().replace(/\s+/g, " ").slice(0, 40);
            return `${element.tagName.toLowerCase()}${idPart}${classPart ? "." + classPart : ""}${label ? ` "${label}"` : ""}`;
        };

        const boxOf = (box) => ({
            left: Math.round(box.left),
            top: Math.round(box.top),
            width: Math.round(box.width),
            height: Math.round(box.height),
        });

        const isVisuallyHidden = (element) => {
            if (element.matches('.skip-link, .sr-only, .visually-hidden, [class*="skip-link"], [class*="sr-only"]')) {
                return true;
            }
            const style = getComputedStyle(element);
            return style.clip === "rect(0px, 0px, 0px, 0px)" || style.clipPath === "inset(50%)";
        };

        const isFixedOrStickyOverlay = (element) => {
            for (let node = element; node && node !== document.body; node = node.parentElement) {
                const position = getComputedStyle(node).position;
                if (position === "fixed" || position === "sticky") {
                    return true;
                }
            }
            return false;
        };

        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const isFullscreenBackdrop = (element) => {
            const style = getComputedStyle(element);
            if (style.position !== "fixed") {
                return false;
            }
            const rect = element.getBoundingClientRect();
            return rect.width >= viewportWidth * 0.9 && rect.height >= viewportHeight * 0.9;
        };

        const visibleElements = [...document.querySelectorAll("body *")].filter(
            (element) => !element.closest("svg, canvas, script, style, noscript") && isVisible(element) && !isVisuallyHidden(element)
        );
        const activeModals = visibleElements.filter(
            (element) =>
                element.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]') &&
                !element.closest('[aria-hidden="true"]')
        );
        const activeModal = activeModals.length > 0 ? activeModals[activeModals.length - 1] : null;
        const allElements = activeModal
            ? visibleElements.filter((element) => element === activeModal || activeModal.contains(element))
            : visibleElements;
        const interactive = allElements.filter((element) =>
            element.matches('button, [role="button"], [role="tab"], input:not([type="hidden"]), select, textarea, a[href]')
        );

        const findings = [];
        const warnings = [];
        const highlightBoxes = [];

        const pageScrollWidth = Math.round(document.documentElement.scrollWidth);
        const pageScrollHeight = Math.round(document.documentElement.scrollHeight);
        const pageScrollsVertically = pageScrollHeight > viewportHeight + 20;
        if (pageScrollWidth > viewportWidth + 2) {
            findings.push({
                kind: "horizontal-overflow",
                message: `Page overflows horizontally: scrollWidth ${pageScrollWidth}px > viewport ${viewportWidth}px`,
            });
        }

        const interactiveBoxes = interactive.map((element) => ({
            element,
            box: element.getBoundingClientRect(),
            isOverlay: isFixedOrStickyOverlay(element),
        }));
        const seenOverlapPairs = new Set();
        for (let firstIndex = 0; firstIndex < interactiveBoxes.length; firstIndex += 1) {
            for (let secondIndex = firstIndex + 1; secondIndex < interactiveBoxes.length; secondIndex += 1) {
                const first = interactiveBoxes[firstIndex];
                const second = interactiveBoxes[secondIndex];
                if (first.element.contains(second.element) || second.element.contains(first.element)) {
                    continue;
                }
                if (pageScrollsVertically && first.isOverlay !== second.isOverlay) {
                    continue;
                }
                const left = Math.max(first.box.left, second.box.left);
                const right = Math.min(first.box.right, second.box.right);
                const top = Math.max(first.box.top, second.box.top);
                const bottom = Math.min(first.box.bottom, second.box.bottom);
                const overlapX = right - left;
                const overlapY = bottom - top;
                if (overlapX <= 3 || overlapY <= 3) {
                    continue;
                }
                const centerX = (left + right) / 2;
                const centerY = (top + bottom) / 2;
                if (centerX < 0 || centerX > viewportWidth || centerY < 0 || centerY > viewportHeight) {
                    continue;
                }
                if (isClippedByAncestor(first.element, centerX, centerY) || isClippedByAncestor(second.element, centerX, centerY)) {
                    continue;
                }
                const hitStack = document.elementsFromPoint(centerX, centerY);
                const hitFirst = hitStack.some((node) => node === first.element || first.element.contains(node));
                const hitSecond = hitStack.some((node) => node === second.element || second.element.contains(node));
                if (hitFirst && hitSecond) {
                    const pairKey = `${describeElement(first.element)}||${describeElement(second.element)}`;
                    if (!seenOverlapPairs.has(pairKey)) {
                        seenOverlapPairs.add(pairKey);
                        findings.push({
                            kind: "overlap",
                            first: describeElement(first.element),
                            second: describeElement(second.element),
                            overlap: `${Math.round(overlapX)}x${Math.round(overlapY)}px`,
                            point: [Math.round(centerX), Math.round(centerY)],
                        });
                        highlightBoxes.push({
                            label: "OVERLAP",
                            left: Math.round(left),
                            top: Math.round(top),
                            width: Math.round(overlapX),
                            height: Math.round(overlapY),
                        });
                    }
                }
            }
        }

        const chromeSurfaces = allElements
            .filter((element) => {
                if (element.matches('header, nav, footer, [role="banner"], [role="navigation"], [role="toolbar"], [role="menubar"]')) {
                    return true;
                }
                const style = getComputedStyle(element);
                const isFixed = style.position === "fixed" || style.position === "sticky";
                if (!isFixed || isFullscreenBackdrop(element)) {
                    return false;
                }
                const isClear = (color) => color === "transparent" || /(,\s*0\)|\/\s*0\))$/.test(color);
                return !isClear(style.backgroundColor) || parseFloat(style.borderTopWidth) > 0 || parseFloat(style.borderBottomWidth) > 0;
            })
            .map((element) => ({
                element,
                box: element.getBoundingClientRect(),
                isOverlay: isFixedOrStickyOverlay(element),
            }));

        const seenSurfacePairs = new Set();
        for (const control of interactiveBoxes) {
            for (const surface of chromeSurfaces) {
                if (control.element === surface.element || control.element.contains(surface.element) || surface.element.contains(control.element)) {
                    continue;
                }
                if (pageScrollsVertically && control.isOverlay !== surface.isOverlay) {
                    const isTopHeaderStraddle =
                        surface.isOverlay &&
                        surface.box.top <= 4 &&
                        control.box.top < surface.box.bottom - 3 &&
                        control.box.bottom > surface.box.bottom + 3;
                    if (!isTopHeaderStraddle) {
                        continue;
                    }
                }
                const left = Math.max(control.box.left, surface.box.left);
                const right = Math.min(control.box.right, surface.box.right);
                const top = Math.max(control.box.top, surface.box.top);
                const bottom = Math.min(control.box.bottom, surface.box.bottom);
                const overlapX = right - left;
                const overlapY = bottom - top;
                if (overlapX <= 3 || overlapY <= 3) {
                    continue;
                }
                const centerX = (left + right) / 2;
                const centerY = (top + bottom) / 2;
                if (centerX < 0 || centerX > viewportWidth || centerY < 0 || centerY > viewportHeight) {
                    continue;
                }
                if (isClippedByAncestor(control.element, centerX, centerY) || isClippedByAncestor(surface.element, centerX, centerY)) {
                    continue;
                }
                const hitStack = document.elementsFromPoint(centerX, centerY);
                const hitControl = hitStack.some((node) => node === control.element || control.element.contains(node));
                const hitSurface = hitStack.some((node) => node === surface.element || surface.element.contains(node));
                if (hitControl && hitSurface) {
                    const pairKey = `${describeElement(control.element)}||${describeElement(surface.element)}`;
                    if (!seenSurfacePairs.has(pairKey)) {
                        seenSurfacePairs.add(pairKey);
                        findings.push({
                            kind: "surface-overlap",
                            first: describeElement(control.element),
                            second: describeElement(surface.element),
                            overlap: `${Math.round(overlapX)}x${Math.round(overlapY)}px`,
                            point: [Math.round(centerX), Math.round(centerY)],
                        });
                        highlightBoxes.push({
                            label: "SURFACE",
                            left: Math.round(left),
                            top: Math.round(top),
                            width: Math.round(overlapX),
                            height: Math.round(overlapY),
                        });
                    }
                }
            }
        }

        const fixedTopSurfaces = chromeSurfaces.filter(
            (surface) =>
                surface.isOverlay &&
                surface.box.top <= 4 &&
                surface.box.height >= 24 &&
                surface.box.height <= viewportHeight * 0.4
        );
        const headingTextNodes = allElements.filter((element) => element.matches("h1, h2, h3, p"));
        for (const textElement of headingTextNodes) {
            if (isFixedOrStickyOverlay(textElement)) {
                continue;
            }
            const textBox = textElement.getBoundingClientRect();
            for (const headerSurface of fixedTopSurfaces) {
                if (headerSurface.element.contains(textElement)) {
                    continue;
                }
                if (window.scrollY > 2) {
                    continue;
                }
                const left = Math.max(textBox.left, headerSurface.box.left);
                const right = Math.min(textBox.right, headerSurface.box.right);
                const top = Math.max(textBox.top, headerSurface.box.top);
                const bottom = Math.min(textBox.bottom, headerSurface.box.bottom);
                if (right - left > 6 && bottom - top > 4 && top >= 0 && bottom <= viewportHeight) {
                    const centerX = (left + right) / 2;
                    const centerY = (top + bottom) / 2;
                    const hitStack = document.elementsFromPoint(centerX, centerY);
                    const hitHeader = hitStack.some((node) => node === headerSurface.element || headerSurface.element.contains(node));
                    const hitText = hitStack.some((node) => node === textElement || textElement.contains(node));
                    if (hitHeader && hitText) {
                        findings.push({
                            kind: "text-occluded",
                            first: describeElement(headerSurface.element),
                            second: describeElement(textElement),
                            overlap: `${Math.round(right - left)}x${Math.round(bottom - top)}px`,
                            point: [Math.round(centerX), Math.round(centerY)],
                        });
                        highlightBoxes.push({
                            label: "OCCLUDED",
                            left: Math.round(left),
                            top: Math.round(top),
                            width: Math.round(right - left),
                            height: Math.round(bottom - top),
                        });
                    }
                }
            }
        }

        for (const item of interactiveBoxes) {
            const { element, box } = item;
            if (isScrolledOutsideScrollContainer(element, box)) {
                continue;
            }
            const clippedSides = [];
            if (box.left < -2) {
                clippedSides.push("left");
            }
            if (box.right > viewportWidth + 2) {
                clippedSides.push("right");
            }
            if (!pageScrollsVertically) {
                if (box.top < -2) {
                    clippedSides.push("top");
                }
                if (box.bottom > viewportHeight + 2) {
                    clippedSides.push("bottom");
                }
            }
            if (clippedSides.length > 0) {
                findings.push({
                    kind: "viewport-clip",
                    element: describeElement(element),
                    sides: clippedSides,
                    box: boxOf(box),
                });
                highlightBoxes.push({ label: "CLIP", ...boxOf(box) });
            }
        }

        for (const image of document.querySelectorAll("img")) {
            if (!isVisible(image)) {
                continue;
            }
            if (image.complete && image.naturalWidth === 0) {
                findings.push({
                    kind: "broken-image",
                    element: describeElement(image),
                    src: image.getAttribute("src") || "",
                });
                highlightBoxes.push({ label: "IMG", ...boxOf(image.getBoundingClientRect()) });
            }
        }

        for (const element of interactive) {
            if (!element.matches('button, [role="button"]')) {
                continue;
            }
            const visibleText = (element.textContent || "").trim();
            const ariaLabel = (element.getAttribute("aria-label") || "").trim();
            const titleText = (element.getAttribute("title") || "").trim();
            const labelledBy = (element.getAttribute("aria-labelledby") || "").trim();
            if (!visibleText && !ariaLabel && !titleText && !labelledBy) {
                findings.push({
                    kind: "unlabeled-control",
                    element: describeElement(element),
                });
                highlightBoxes.push({ label: "NO-LABEL", ...boxOf(element.getBoundingClientRect()) });
            }
        }

        for (const element of allElements) {
            if (element.matches("input, textarea, select")) {
                continue;
            }
            const style = getComputedStyle(element);
            const hasDirectText = [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim().length > 0);
            if (!hasDirectText) {
                continue;
            }
            if (element.scrollWidth > element.clientWidth + 2 && style.overflowX !== "visible") {
                const hasTooltip = Boolean(element.getAttribute("title") || element.closest("[title]"));
                if (!hasTooltip) {
                    warnings.push({
                        kind: "silent-truncation",
                        element: describeElement(element),
                        scrollWidth: Math.round(element.scrollWidth),
                        clientWidth: Math.round(element.clientWidth),
                    });
                }
            }
        }

        for (const item of interactiveBoxes) {
            if (item.box.width < 20 || item.box.height < 20) {
                warnings.push({
                    kind: "tiny-target",
                    element: describeElement(item.element),
                    size: `${Math.round(item.box.width)}x${Math.round(item.box.height)}px`,
                });
            }
        }

        return {
            interactiveCount: interactive.length,
            findings: findings.slice(0, 30),
            findingsTotal: findings.length,
            warnings: warnings.slice(0, 20),
            warningsTotal: warnings.length,
            highlightBoxes: highlightBoxes.slice(0, 20),
        };
    });
}
