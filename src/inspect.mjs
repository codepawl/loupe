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

        // orphan-wrap: flex-wrap row with 3..12 pill/button/link items where last row has 1 orphan item
        for (const container of allElements) {
            const containerStyle = getComputedStyle(container);
            const isFlex = containerStyle.display === "flex" || containerStyle.display === "inline-flex";
            const isRow = containerStyle.flexDirection.startsWith("row");
            const isWrap = containerStyle.flexWrap === "wrap" || containerStyle.flexWrap === "wrap-reverse";
            if (!isFlex || !isRow || !isWrap) {
                continue;
            }
            const containerBox = container.getBoundingClientRect();
            if (containerBox.width < 240) {
                continue;
            }
            const visibleChildren = [...container.children].filter((child) => isVisible(child));
            if (visibleChildren.length < 3 || visibleChildren.length > 12) {
                continue;
            }
            const itemSelector = 'button, a, [role="tab"], [role="button"], [role="radio"], [role="option"], label';
            const allMatchItem = visibleChildren.every((child) => {
                if (!child.matches(itemSelector)) {
                    return false;
                }
                return child.getBoundingClientRect().height <= 64;
            });
            if (!allMatchItem) {
                continue;
            }
            const childEntries = visibleChildren
                .map((element) => ({ element, rect: element.getBoundingClientRect() }))
                .sort((first, second) => (Math.abs(first.rect.top - second.rect.top) > 4 ? first.rect.top - second.rect.top : first.rect.left - second.rect.left));
            const rows = [];
            for (const entry of childEntries) {
                const currentRow = rows.length > 0 ? rows[rows.length - 1] : null;
                if (
                    currentRow &&
                    Math.abs(entry.rect.top - currentRow.top) <= Math.max(8, Math.min(currentRow.height, entry.rect.height) * 0.45)
                ) {
                    currentRow.items.push(entry);
                    currentRow.height = Math.max(currentRow.height, entry.rect.height);
                } else {
                    rows.push({ top: entry.rect.top, height: entry.rect.height, items: [entry] });
                }
            }
            if (rows.length < 2) {
                continue;
            }
            const lastRow = rows[rows.length - 1];
            const previousRow = rows[rows.length - 2];
            if (lastRow.items.length === 1 && previousRow.items.length >= 2) {
                const orphanItem = lastRow.items[0];
                if (orphanItem.rect.width < containerBox.width * 0.65) {
                    const paddingRight = parseFloat(containerStyle.paddingRight) || 0;
                    const previousRowRight = Math.max(...previousRow.items.map((entry) => entry.rect.right));
                    const unusedWidth = Math.max(0, Math.round(containerBox.right - paddingRight - previousRowRight));
                    const rowPattern = rows.map((row) => row.items.length).join("+");
                    findings.push({
                        kind: "orphan-wrap",
                        element: describeElement(container),
                        message: `Flex row wrapped 1 orphan item (${describeElement(orphanItem.element)}) onto the last line (${rowPattern}, ${unusedWidth}px unused on previous row)`,
                    });
                    highlightBoxes.push({ label: "ORPHAN", ...boxOf(containerBox) });
                }
            }
        }

        // nested-scroll: floating overlay with both an outer and inner vertically scrollable element
        const scrollsVertically = (element) => {
            const style = getComputedStyle(element);
            return (style.overflowY === "auto" || style.overflowY === "scroll") && element.scrollHeight > element.clientHeight + 4;
        };
        const floatingOverlays = allElements.filter((element) => {
            if (element.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], [role="listbox"], [popover]:popover-open')) {
                return true;
            }
            const style = getComputedStyle(element);
            if (style.position !== "fixed" && style.position !== "absolute") {
                return false;
            }
            if (isFullscreenBackdrop(element) || element.matches("header, nav, footer, aside")) {
                return false;
            }
            const rect = element.getBoundingClientRect();
            return rect.width >= 80 && rect.height >= 40 && rect.height < viewportHeight * 0.9;
        });
        const seenNestedScrollInner = new Set();
        for (const overlay of floatingOverlays) {
            const scrollables = [overlay, ...overlay.querySelectorAll("*")].filter(
                (node) => isVisible(node) && scrollsVertically(node)
            );
            for (const outer of scrollables) {
                for (const inner of scrollables) {
                    if (outer === inner || !outer.contains(inner) || seenNestedScrollInner.has(inner)) {
                        continue;
                    }
                    seenNestedScrollInner.add(inner);
                    findings.push({
                        kind: "nested-scroll",
                        element: describeElement(inner),
                        message: `Nested vertical scroll inside ${describeElement(overlay)} (${describeElement(outer)} and ${describeElement(inner)} both scroll)`,
                    });
                    highlightBoxes.push({ label: "NESTED-SCROLL", ...boxOf(inner.getBoundingClientRect()) });
                }
            }
        }

        // all-disabled-menu: visible floating menu container where every item is disabled
        const menuContainers = allElements.filter((element) => {
            if (element.matches('[role="menu"], [role="listbox"], [popover]:popover-open')) {
                return true;
            }
            const style = getComputedStyle(element);
            if (style.position !== "fixed" && style.position !== "absolute") {
                return false;
            }
            if (isFullscreenBackdrop(element) || element.matches('header, nav, footer, aside, dialog, [role="dialog"], [role="alertdialog"]')) {
                return false;
            }
            const rect = element.getBoundingClientRect();
            return rect.width <= 480 && rect.height <= 480;
        });
        const innermostMenus = menuContainers.filter(
            (candidate) => !menuContainers.some((other) => other !== candidate && candidate.contains(other))
        );
        for (const menuContainer of innermostMenus) {
            const menuItems = [...menuContainer.querySelectorAll('button, [role="menuitem"], [role="option"], [role="menuitemcheckbox"], [role="menuitemradio"]')].filter(
                (item) => isVisible(item)
            );
            if (menuItems.length >= 2) {
                const allDisabled = menuItems.every(
                    (item) => Boolean(item.disabled) || item.getAttribute("aria-disabled") === "true"
                );
                if (allDisabled) {
                    findings.push({
                        kind: "all-disabled-menu",
                        element: describeElement(menuContainer),
                        message: `Visible menu ${describeElement(menuContainer)} has ${menuItems.length} items and all are disabled`,
                    });
                    highlightBoxes.push({ label: "ALL-DISABLED", ...boxOf(menuContainer.getBoundingClientRect()) });
                }
            }
        }

        // duplicate-control (warnings): simultaneous search inputs, redundant back controls, identical sibling buttons
        const searchInputs = allElements.filter((element) => {
            if (!element.matches("input")) {
                return false;
            }
            const inputType = (element.getAttribute("type") || "text").toLowerCase();
            if (inputType === "hidden" || inputType === "checkbox" || inputType === "radio" || inputType === "file" || inputType === "submit" || inputType === "button") {
                return false;
            }
            const role = (element.getAttribute("role") || "").toLowerCase();
            const hint = `${element.getAttribute("placeholder") || ""} ${element.getAttribute("aria-label") || ""}`;
            return inputType === "search" || role === "searchbox" || /\bsearch\b/i.test(hint);
        });
        if (searchInputs.length >= 2) {
            warnings.push({
                kind: "duplicate-control",
                element: searchInputs.slice(0, 3).map(describeElement).join(" & "),
                message: `${searchInputs.length} search inputs visible simultaneously`,
            });
        }

        const normalizeControlLabel = (element) =>
            (element.getAttribute("aria-label") || element.textContent || "").trim().replace(/\s+/g, " ");
        const headerSelector = 'header, [role="banner"], [role="toolbar"]';
        const headerBackControl = allElements.find((element) => {
            if (!element.matches('button, a, [role="button"]') || !element.closest(headerSelector)) {
                return false;
            }
            return /^(go\s+)?back\b/i.test(normalizeControlLabel(element));
        });
        if (headerBackControl) {
            const secondaryBackControl = allElements.find((element) => {
                if (!element.matches('button, a, [role="button"]') || element.closest(headerSelector)) {
                    return false;
                }
                return /^(go\s+)?back(\s+to\b.*)?$/i.test(normalizeControlLabel(element));
            });
            if (secondaryBackControl) {
                warnings.push({
                    kind: "duplicate-control",
                    element: describeElement(secondaryBackControl),
                    message: `Redundant back control while top bar already has ${describeElement(headerBackControl)}`,
                });
            }
        }

        for (const container of allElements) {
            const siblingButtons = [...container.children].filter(
                (child) => child.matches("button") && isVisible(child) && !child.disabled
            );
            if (siblingButtons.length < 2) {
                continue;
            }
            const seenLabels = new Map();
            for (const button of siblingButtons) {
                const label = normalizeControlLabel(button).toLowerCase();
                if (label.length < 2) {
                    continue;
                }
                seenLabels.set(label, (seenLabels.get(label) || 0) + 1);
            }
            for (const [label, count] of seenLabels.entries()) {
                if (count >= 2) {
                    warnings.push({
                        kind: "duplicate-control",
                        element: describeElement(container),
                        message: `Duplicate sibling buttons labeled "${label}" in the same container`,
                    });
                    break;
                }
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
