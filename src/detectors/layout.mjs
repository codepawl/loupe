export function runLayoutDetectors(ctx, probeHitTest) {
    const {
        getStyle,
        getRect,
        isVisible,
        isClippedByAncestor,
        isScrolledOutsideScrollContainer,
        readNormalizedLabel,
        describeElement,
        buildCssSelector,
        isRuleIgnoredOnElement,
        boxOf,
        isFixedOrStickyOverlay,
        isClearColor,
        parseRgba,
        viewportWidth,
        viewportHeight,
        isFullscreenBackdrop,
        getFloatingLayer,
        getTightTextRect,
        countTextLines,
        compositeEffectiveBackground,
        activeModal,
        activeModals,
        allElements,
        containers,
        groups,
        textRects,
        directText,
        interactive,
        interactiveBoxes,
        findings,
        warnings,
        highlightBoxes,
        pageScrollWidth,
        pageScrollsVertically,
    } = ctx;

    const mobile = navigator.maxTouchPoints > 0 && screen.width < 768;
    if (mobile && viewportWidth > screen.width * 1.5 && !document.querySelector('meta[name="viewport" i]')) {
        warnings.push({ kind: "viewport-meta", element: "head", message: "Missing viewport meta tag on a scaled mobile page." });
    }
    const layoutWidth = document.documentElement.clientWidth || viewportWidth;
    if (pageScrollWidth > layoutWidth + 2) {
        findings.push({
            kind: "horizontal-overflow",
            message: `Page overflows horizontally: scrollWidth ${pageScrollWidth}px > viewport ${layoutWidth}px`,
        });
    }

    // A row can move out from under a fixed footer when its own scrollport
    // reserves enough space. Check its final position without scrolling it.
    const clearsFooter = (row, footer) => {
        if (row.isOverlay || !footer.isOverlay || footer.box.top < viewportHeight / 2) return false;
        for (let parent = row.element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
            if (parent.contains(footer.element)) break;
            if (!/auto|scroll/.test(getStyle(parent).overflowY)) continue;
            const remaining = parent.scrollHeight - parent.clientHeight - parent.scrollTop;
            if (remaining > 0 && row.box.bottom - remaining <= footer.box.top) return true;
        }
        return false;
    };
    const seenOverlapPairs = new Set();
    const seenOverlapElements = new Set();
    const overlaps = ctx.pairs(interactiveBoxes, false);
    for (let firstIndex = 0; firstIndex < interactiveBoxes.length; firstIndex += 1) {
        const neighbors = overlaps?.[firstIndex];
        const end = neighbors ? neighbors.length : interactiveBoxes.length;
        for (let cursor = neighbors ? 0 : firstIndex + 1; cursor < end; cursor++) {
            const secondIndex = neighbors ? neighbors[cursor] : cursor;
            const first = interactiveBoxes[firstIndex];
            const second = interactiveBoxes[secondIndex];
            if (first.element.contains(second.element) || second.element.contains(first.element)) {
                continue;
            }
            if (first.floatingLayer !== second.floatingLayer) {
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
            if (clearsFooter(first, second) || clearsFooter(second, first)) continue;
            const field = first.element.matches("input") ? first : second;
            const link = field === first ? second : first;
            if (field.element.matches("input") && link.element.matches("a[href]")) {
                const wrapper = link.element.parentElement;
                const padding = parseFloat(getStyle(field.element).paddingRight);
                if (wrapper.parentElement === field.element.parentElement && getStyle(wrapper).position === "absolute" &&
                    link.box.left >= field.box.right - padding && link.box.right <= field.box.right &&
                    link.box.top >= field.box.top && link.box.bottom <= field.box.bottom) continue;
            }
            // A small end adornment can share a field or row without covering its text.
            const button = first.element.matches("button") ? first : second;
            const row = button === first ? second : first;
            if (row.element.matches("input, a[href]") && button.element.matches("button[aria-label]") &&
                row.element.parentElement === button.element.parentElement && getStyle(button.element).position === "absolute" &&
                button.box.width < row.box.width / 4 && Math.abs(button.box.right - row.box.right) <= 12 &&
                overlapY >= button.box.height * 0.85 && !row.element.value && !row.element.placeholder &&
                (getTightTextRect(row.element)?.right ?? row.box.left) < button.box.left) continue;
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
                    seenOverlapElements.add(`${describeElement(first.element)}||${describeElement(second.element)}`);
                    seenOverlapElements.add(`${describeElement(second.element)}||${describeElement(first.element)}`);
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
            const style = getStyle(element);
            const isFixed = style.position === "fixed" || style.position === "sticky";
            if (!isFixed || isFullscreenBackdrop(element)) {
                return false;
            }
            if (element.matches('[role="menu"], [role="listbox"], [popover]:popover-open')) {
                return false;
            }
            return !isClearColor(style.backgroundColor) || parseFloat(style.borderTopWidth) > 0 || parseFloat(style.borderBottomWidth) > 0;
        })
        .map((element) => ({
            element,
            box: getRect(element),
            isOverlay: isFixedOrStickyOverlay(element),
            floatingLayer: getFloatingLayer(element),
        }));

    const seenSurfacePairs = new Set();
    for (const control of interactiveBoxes) {
        for (const surface of chromeSurfaces) {
            if (control.element === surface.element || control.element.contains(surface.element) || surface.element.contains(control.element)) {
                continue;
            }
            if (control.floatingLayer !== surface.floatingLayer) {
                continue;
            }
            if (pageScrollsVertically && control.isOverlay !== surface.isOverlay) {
                const isTopHeaderStraddle =
                    window.scrollY <= 2 &&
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
            if (clearsFooter(control, surface)) continue;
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

    const seenTextOccludedPairs = new Set();
    const fixedTopSurfaces = chromeSurfaces.filter(
        (surface) =>
            surface.isOverlay &&
            surface.box.top <= 4 &&
            surface.box.height >= 24 &&
            surface.box.height <= viewportHeight * 0.4
    );
    const headingTextNodes = ctx.select("h1, h2, h3, p");
    for (const textElement of headingTextNodes) {
        if (isFixedOrStickyOverlay(textElement) || window.scrollY > 2) {
            continue;
        }
        const textBox = getRect(textElement);
        for (const headerSurface of fixedTopSurfaces) {
            if (headerSurface.element.contains(textElement)) {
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
                    seenTextOccludedPairs.add(`${describeElement(headerSurface.element)}||${describeElement(textElement)}`);
                    seenTextOccludedPairs.add(`${describeElement(textElement)}||${describeElement(headerSurface.element)}`);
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
        if (clippedSides.length > 0 && !isScrolledOutsideScrollContainer(element, box)) {
            // A parked drawer can place an entire navigation tree offscreen.
            const drawer = element.closest('aside,nav,[role="navigation"]');
            if (drawer && drawer !== element && ["fixed","absolute"].includes(getStyle(drawer).position)) {
                const bounds = getRect(drawer);
                if (bounds.right <= 0 && box.right <= 0 && !drawer.contains(document.activeElement)) continue;
            }
            findings.push({
                kind: "viewport-clip",
                element: describeElement(element),
                sides: clippedSides,
                box: boxOf(box),
            });
            highlightBoxes.push({ label: "CLIP", ...boxOf(box) });
        }
    }

    for (const image of ctx.lookup("img")) {
        if (!isVisible(image)) {
            continue;
        }
        if (image.complete && image.naturalWidth === 0) {
            findings.push({
                kind: "broken-image",
                element: describeElement(image),
                src: image.getAttribute("src") || "",
            });
            highlightBoxes.push({ label: "IMG", ...boxOf(getRect(image)) });
        }
    }

    // An aria-hidden glyph can make textContent nonempty without naming the button.
    const hasLabelContent = (node) => {
        for (const child of node.childNodes) {
            if (child.nodeType === Node.TEXT_NODE && child.data.trim()) return true;
            if (child.nodeType !== Node.ELEMENT_NODE || child.matches('[aria-hidden="true" i], [hidden], style, script')) continue;
            if (child.getAttribute("aria-label")?.trim() || child.getAttribute("alt")?.trim()) return true;
            if (hasLabelContent(child)) return true;
        }
        return false;
    };
    for (const element of interactive) {
        if (!element.matches('button, [role="button"]')) {
            continue;
        }
        const ariaLabel = (element.getAttribute("aria-label") || "").trim();
        const titleText = (element.getAttribute("title") || "").trim();
        const labelledBy = (element.getAttribute("aria-labelledby") || "").trim();
        if (!ariaLabel && !titleText && !labelledBy && !hasLabelContent(element)) {
            findings.push({
                kind: "unlabeled-control",
                element: describeElement(element),
                selector: buildCssSelector(element),
            });
            highlightBoxes.push({ label: "NO-LABEL", ...boxOf(getRect(element)) });
        }
    }

    for (const element of allElements) {
        if (element.matches("input, textarea, select")) {
            continue;
        }
        const style = getStyle(element);
        if (["hidden", "clip"].includes(style.overflowX) && element.scrollWidth > element.clientWidth + 2 && directText(element)) {
            if (style.backgroundImage !== "none" && parseFloat(style.textIndent) < -999) continue;
            const text = getTightTextRect(element);
            const bounds = getRect(element);
            if (text && text.left >= bounds.left && text.right <= bounds.right && style.textOverflow !== "ellipsis") continue;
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

    // Check structural clipping separately from single-line truncation.
    // Scrollable containers and decorative overhangs are intentional.
    const paintedLayers = new Set();
    let canvasBudget = 8;
    for (const element of activeModal ? activeModal.querySelectorAll("canvas") : ctx.lookup("canvas")) {
        if (!canvasBudget) break;
        if (!isVisible(element)) continue;
        const style = getStyle(element);
        const box = getRect(element);
        if (box.width < 200 || box.height < 100 || style.backgroundImage !== "none") continue;
        canvasBudget--;
        // Never request a context on the app's canvas. Doing so could prevent WebGL initialization.
        const sample = document.createElement("canvas");
        sample.width = 64;
        sample.height = 32;
        const ctx = sample.getContext("2d");
        try {
            ctx.drawImage(element, 0, 0, 64, 32);
            const pixels = ctx.getImageData(0, 0, 64, 32).data;
            const layer = [box.left,box.top,box.width,box.height].join("/");
            const positioned = style.position === "absolute" || style.position === "fixed";
            if (pixels.some(value => value)) {
                // Drawing apps put a transparent pointer layer above the artwork.
                if (positioned && style.pointerEvents === "none") paintedLayers.add(layer);
            } else {
                if (positioned && style.pointerEvents !== "none" && paintedLayers.has(layer)) continue;
                warnings.push({
                    kind: "blank-canvas", selector: buildCssSelector(element), element: describeElement(element),
                    message: "Large canvas sampled as fully transparent. Check whether drawing has finished.",
                });
            }
        } catch {
            // Cross-origin pixel data is unavailable.
        }
    }
    for (const element of allElements) {
        const style = getStyle(element);
        if (mobile && element.matches("p, li, small") && parseFloat(style.fontSize) < 11 &&
            element.textContent.trim().length >= 24 && getTightTextRect(element)) {
            warnings.push({ kind: "tiny-text", element: describeElement(element), selector: buildCssSelector(element),
                message: "Body text renders at " + style.fontSize + " on mobile." });
        }
        if (mobile && element.matches("input, textarea, select") && !element.matches(":disabled, [readonly]") &&
            /^(text|search|email|url|password|number|tel|textarea|select-one)$/.test(element.type) && parseFloat(style.fontSize) < 16) {
            warnings.push({ kind: "small-input-font", element: describeElement(element), selector: buildCssSelector(element),
                message: "Editable field uses " + style.fontSize + " text on mobile. Check zoom on focus." });
        }
        if (["hidden", "clip"].includes(style.overflowY) && element.matches("p, h1, h2, h3, li, label") &&
            style.webkitLineClamp === "none" && !element.hasAttribute("title") &&
            element.scrollHeight > element.clientHeight + 4) {
            const text = getTightTextRect(element);
            if (text && text.bottom > getRect(element).bottom + 4) {
                warnings.push({
                    kind: "clipped-content", selector: buildCssSelector(element), element: describeElement(element),
                    message: "Text extends below the container's clipped bottom edge.",
                });
                continue;
            }
        }
        if (!["hidden", "clip"].includes(style.overflowX) || element.scrollWidth <= element.clientWidth + 4) continue;
        if (element.matches("body, html, input, textarea, select, button, [title]") || style.textOverflow === "ellipsis") continue;
        const bounds = getRect(element);
        const clipped = [...element.children].find(child => {
            if (!isVisible(child) || !child.textContent.trim()) return false;
            const box = getRect(child);
            return box.left < bounds.right && box.right > bounds.right + 4 &&
                (child.matches("table, button, a[href]") || /grid|flex/.test(style.display) || getStyle(child).position === "absolute");
        });
        if (clipped) {
            warnings.push({
                kind: "clipped-content", selector: buildCssSelector(element), element: describeElement(element),
                message: describeElement(clipped) + " extends " + Math.round(getRect(clipped).right - bounds.right) + "px past the clipped right edge.",
            });
        }
    }

    for (const item of interactiveBoxes) {
        const minimum = mobile || Math.max(item.box.width, item.box.height) < 24 ? 24 : 20;
        if (Math.round(item.box.width) < minimum || Math.round(item.box.height) < minimum) {
            const labeled = [...(item.element.labels || [])].some(label =>
                isVisible(label) && getRect(label).width >= 24 && getRect(label).height >= 16 && label.textContent.trim());
            if (labeled) continue;
            const isInlineTextLink =
                item.element.matches("a[href]") &&
                item.box.width >= 20 &&
                item.box.height >= 14 &&
                readNormalizedLabel(item.element).length >= 2 &&
                isClearColor(getStyle(item.element).backgroundColor) &&
                parseFloat(getStyle(item.element).borderTopWidth) === 0;
            if (isInlineTextLink) continue;
            // A wide text label on a native, auto-height button can be
            // shorter than 24px. Only exempt it if its 24px hit area is clear.
            const nativeLabel = item.element.matches("button") && item.box.width >= 24 &&
                item.box.height >= 20 && item.element.textContent.trim().length >= 2 &&
                getStyle(item.element).appearance === "auto" &&
                item.element.computedStyleMap?.().get("height")?.value === "auto";
            const x = (item.box.left + item.box.right) / 2;
            const y = (item.box.top + item.box.bottom) / 2;
            const isolated = (nativeLabel || item.element.matches("a[href]")) && !interactiveBoxes.some(other => {
                if (other === item || item.floatingLayer !== other.floatingLayer) return false;
                const dy = Math.max(0, Math.abs(y - (other.box.top + other.box.bottom) / 2) - Math.max(12, other.box.height / 2));
                if (dy >= 11.5) return false;
                const dx = Math.max(0, Math.abs(x - (other.box.left + other.box.right) / 2) - Math.max(12, other.box.width / 2));
                return Math.hypot(dx, dy) < 11.5;
            });
            if (!isolated) {
                warnings.push({
                    kind: "tiny-target",
                    element: describeElement(item.element),
                    selector: buildCssSelector(item.element),
                    message: "Target measures " + Math.round(item.box.width) + "x" + Math.round(item.box.height) + "px, below " + minimum + "px.",
                    size: `${Math.round(item.box.width)}x${Math.round(item.box.height)}px`,
                });
            }
        }
    }

    const isIconOnlyButton = (button, rect) => {
        const rawText = (typeof button.innerText === "string" ? button.innerText : button.textContent || "")
            .trim()
            .replace(/\s+/g, "");
        const hasAlphanumeric = /[A-Za-z0-9]/.test(rawText);
        if (hasAlphanumeric || rawText.length > 2) {
            return false;
        }
        const hasIconChild = Boolean(button.querySelector('svg, img, i, [class*="icon"]'));
        const hasAccessibleLabel = Boolean((button.getAttribute("aria-label") || button.getAttribute("title") || "").trim());
        return hasIconChild || hasAccessibleLabel || (rect.width <= 56 && rect.height <= 56);
    };

    const classifyButtonTier = (button) => {
        const style = getStyle(button);
        if (!isClearColor(style.backgroundColor)) {
            return "filled";
        }
        const hasBorder =
            (parseFloat(style.borderTopWidth) >= 1 && !isClearColor(style.borderTopColor)) ||
            (parseFloat(style.borderBottomWidth) >= 1 && !isClearColor(style.borderBottomColor));
        return hasBorder ? "bordered" : "ghost";
    };

    const groupByVerticalRow = (entries) => {
        const sorted = [...entries].sort((first, second) => first.midY - second.midY);
        const rows = [];
        for (const entry of sorted) {
            const targetRow = rows.find((row) => Math.abs(row.midY - entry.midY) <= 6);
            if (targetRow) {
                targetRow.items.push(entry);
            } else {
                rows.push({ midY: entry.midY, items: [entry] });
            }
        }
        return rows;
    };

    const reportedIconSizeControls = new WeakSet();
    const reportedTextSizeGroups = new Set();
    const barSelector = 'header, nav, [role="toolbar"], [role="menubar"]';
    // Outside explicit toolbars only direct siblings can form a button
    // group. Index the sparse candidates once on link-heavy result pages.
    const actionParents = ctx.evalOptions.scope ? null : new Map();
    if (actionParents) {
        for (const control of document.querySelectorAll('button,[role="button"],a.btn,input[type="submit"],input[type="button"]')) {
            const parent = control.parentElement;
            actionParents.set(parent,(actionParents.get(parent) ?? 0)+1);
        }
    }
    const lacksPeers = node => actionParents && (actionParents.get(node) ?? 0) < 2;
    const rowContainers = containers.filter((element) => {
        if (element.matches(barSelector)) {
            return true;
        }
        if (lacksPeers(element)) return false;
        const style = getStyle(element);
        return (style.display === "flex" || style.display === "inline-flex") && style.flexDirection.startsWith("row") && !element.closest(barSelector);
    });

    for (const container of rowContainers) {
        const isExplicitBar = container.matches(barSelector);
        const peerButtons = [...container.querySelectorAll('button, [role="button"]')].filter((button) => {
            if (!isVisible(button)) {
                return false;
            }
            const nestedOverlay = button.closest('dialog, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [popover]');
            if (nestedOverlay && nestedOverlay !== activeModal && container.contains(nestedOverlay)) {
                return false;
            }
            if (!isExplicitBar && button.parentElement !== container) {
                return false;
            }
            return true;
        });
        if (peerButtons.length < 2) {
            continue;
        }
        // Both size checks require a rounded dimension difference of at least 3px.
        const reference = getRect(peerButtons[0]);
        if (peerButtons.every(button => {
            const rect = getRect(button);
            return rect.width === reference.width && rect.height === reference.height;
        })) continue;
        const entries = peerButtons.map((element) => {
            const rect = getRect(element);
            return {
                element,
                rect,
                midY: rect.top + rect.height / 2,
                iconOnly: isIconOnlyButton(element, rect),
            };
        });
        for (const row of groupByVerticalRow(entries)) {
            const iconPeers = row.items.filter(
                (entry) =>
                    entry.iconOnly &&
                    entry.rect.width <= 64 &&
                    entry.rect.height <= 64 &&
                    !reportedIconSizeControls.has(entry.element)
            );
            if (iconPeers.length >= 2) {
                const widths = iconPeers.map((entry) => Math.round(entry.rect.width));
                const heights = iconPeers.map((entry) => Math.round(entry.rect.height));
                const widthDelta = Math.max(...widths) - Math.min(...widths);
                const heightDelta = Math.max(...heights) - Math.min(...heights);
                if (widthDelta >= 3 || heightDelta >= 3) {
                    const sortedByArea = [...iconPeers].sort(
                        (first, second) => first.rect.width * first.rect.height - second.rect.width * second.rect.height
                    );
                    const smallest = sortedByArea[0];
                    const largest = sortedByArea[sortedByArea.length - 1];
                    for (const peer of iconPeers) {
                        reportedIconSizeControls.add(peer.element);
                    }
                    findings.push({
                        kind: "sibling-size-mismatch",
                        element: describeElement(container),
                        message: `Same-row icon buttons differ in size: ${describeElement(smallest.element)} is ${Math.round(smallest.rect.width)}x${Math.round(smallest.rect.height)}px while ${describeElement(largest.element)} is ${Math.round(largest.rect.width)}x${Math.round(largest.rect.height)}px`,
                    });
                    highlightBoxes.push({ label: "SIZE", ...boxOf(smallest.rect) });
                    highlightBoxes.push({ label: "SIZE", ...boxOf(largest.rect) });
                }
            }

            const textBuckets = new Map();
            for (const entry of row.items) {
                if (entry.iconOnly) {
                    continue;
                }
                const label = readNormalizedLabel(entry.element);
                if (/\bsearch\b/i.test(label) || entry.element.querySelector("kbd")) {
                    continue;
                }
                const tier = classifyButtonTier(entry.element);
                const parentKey = entry.element.parentElement;
                if (!textBuckets.has(parentKey)) {
                    textBuckets.set(parentKey, new Map());
                }
                const tierMap = textBuckets.get(parentKey);
                if (!tierMap.has(tier)) {
                    tierMap.set(tier, []);
                }
                tierMap.get(tier).push(entry);
            }
            for (const [parentNode, tierMap] of textBuckets.entries()) {
                for (const [tier, group] of tierMap.entries()) {
                    if (group.length < 2) {
                        continue;
                    }
                    const groupKey = `${describeElement(parentNode)}::${tier}::${Math.round(row.midY / 10)}`;
                    if (reportedTextSizeGroups.has(groupKey)) {
                        continue;
                    }
                    const heights = group.map((entry) => Math.round(entry.rect.height));
                    if (Math.max(...heights) - Math.min(...heights) >= 3) {
                        reportedTextSizeGroups.add(groupKey);
                        const sortedByHeight = [...group].sort((first, second) => first.rect.height - second.rect.height);
                        const shortest = sortedByHeight[0];
                        const tallest = sortedByHeight[sortedByHeight.length - 1];
                        warnings.push({
                            kind: "sibling-size-mismatch",
                            element: describeElement(container),
                            message: `Same-row ${tier} buttons differ in height: ${describeElement(shortest.element)} is ${Math.round(shortest.rect.height)}px while ${describeElement(tallest.element)} is ${Math.round(tallest.rect.height)}px`,
                        });
                    }
                }
            }
        }
    }

    // orphan-wrap: flex-wrap row with 3..12 pill/button/link items where last row has 1 orphan item
    for (const container of groups) {
        if (container.childElementCount < 3) continue;
        const containerStyle = getStyle(container);
        if (containerStyle.flexWrap === "nowrap" ||
            !["flex","inline-flex"].includes(containerStyle.display) ||
            !containerStyle.flexDirection.startsWith("row")) continue;
        const containerBox = getRect(container);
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
            return getRect(child).height <= 64;
        });
        if (!allMatchItem) {
            continue;
        }
        const childEntries = visibleChildren
            .map((element) => ({ element, rect: getRect(element) }))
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
        const style = getStyle(element);
        return (style.overflowY === "auto" || style.overflowY === "scroll") && element.scrollHeight > element.clientHeight + 4;
    };
    const floatingOverlays = ctx.floating.filter((element) => {
        if (element.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], [role="listbox"], [popover]:popover-open')) {
            return true;
        }
        const style = getStyle(element);
        if (style.position !== "fixed" && style.position !== "absolute") {
            return false;
        }
        if (isFullscreenBackdrop(element) || element.matches("header, nav, footer, aside")) {
            return false;
        }
        const rect = getRect(element);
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
                highlightBoxes.push({ label: "NESTED-SCROLL", ...boxOf(getRect(inner)) });
            }
        }
    }

    // all-disabled-menu: visible floating menu container where every item is disabled
    const menuContainers = ctx.floating.filter((element) => {
        if (element.matches('[role="menu"], [role="listbox"], [popover]:popover-open')) {
            return true;
        }
        const style = getStyle(element);
        if (style.position !== "fixed" && style.position !== "absolute") {
            return false;
        }
        if (isFullscreenBackdrop(element) || element.matches('header, nav, footer, aside, dialog, [role="dialog"], [role="alertdialog"]')) {
            return false;
        }
        const rect = getRect(element);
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
                highlightBoxes.push({ label: "ALL-DISABLED", ...boxOf(getRect(menuContainer)) });
            }
        }
    }

    // duplicate-control (warnings): simultaneous search inputs, redundant back controls, identical sibling buttons
    const searchInputs = ctx.select("input").filter((element) => {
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

    const headerSelector = 'header, [role="banner"], [role="toolbar"]';
    const headerBackControl = ctx.select('button, a, [role="button"]').find((element) => {
        if (!element.closest(headerSelector)) return false;
        return /^(go\s+)?back\b/i.test(readNormalizedLabel(element));
    });
    if (headerBackControl) {
        const secondaryBackControl = allElements.find((element) => {
            if (!element.matches('button, a, [role="button"]') || element.closest(headerSelector)) {
                return false;
            }
            return /^(go\s+)?back(\s+to\b.*)?$/i.test(readNormalizedLabel(element));
        });
        if (secondaryBackControl) {
            warnings.push({
                kind: "duplicate-control",
                element: describeElement(secondaryBackControl),
                message: `Redundant back control while top bar already has ${describeElement(headerBackControl)}`,
            });
        }
    }

    for (const container of groups) {
        if (lacksPeers(container)) continue;
        const siblingButtons = [...container.children].filter(
            (child) => child.matches("button") && isVisible(child) && !child.disabled
        );
        if (siblingButtons.length < 2) {
            continue;
        }
        const seenLabels = new Map();
        for (const button of siblingButtons) {
            const label = readNormalizedLabel(button).toLowerCase();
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

    // text-collision: tight text-node bounding boxes overlapping visibly in the same layer
    const textRectEntries = [];
    for (const element of allElements) {
        if (!element.matches("h1, h2, h3, h4, p, span, a, button, label, li, dt, dd") &&
            !(element.localName === "div" && getStyle(element).position === "absolute")) {
            continue;
        }
        if (isFixedOrStickyOverlay(element)) {
            continue;
        }
        const tightRect = getTightTextRect(element);
        if (!tightRect) {
            continue;
        }
        if (tightRect.right < 0 || tightRect.left > viewportWidth || tightRect.bottom < 0 || tightRect.top > viewportHeight * 2) {
            continue;
        }
        textRectEntries.push({
            element,
            rect: tightRect,
            floatingLayer: getFloatingLayer(element),
        });
    }
    textRectEntries.sort((first, second) => first.rect.top - second.rect.top);
    const seenTextCollisions = new Set();
    for (let firstIndex = 0; firstIndex < textRectEntries.length; firstIndex += 1) {
        const first = textRectEntries[firstIndex];
        for (let secondIndex = firstIndex + 1; secondIndex < textRectEntries.length; secondIndex += 1) {
            const second = textRectEntries[secondIndex];
            if (second.rect.top >= first.rect.bottom - 4) {
                break;
            }
            if (second.rect.left >= first.rect.right - 4 || first.rect.left >= second.rect.right - 4) continue;
            if (first.element.contains(second.element) || second.element.contains(first.element)) {
                continue;
            }
            const below = first.rect.top >= viewportHeight;
            const positioned = [first, second].some(entry => getStyle(entry.element).position === "absolute");
            if (first.floatingLayer !== second.floatingLayer && !(below && positioned)) {
                continue;
            }
            const left = Math.max(first.rect.left, second.rect.left);
            const right = Math.min(first.rect.right, second.rect.right);
            const top = Math.max(first.rect.top, second.rect.top);
            const bottom = Math.min(first.rect.bottom, second.rect.bottom);
            const overlapX = right - left;
            const overlapY = bottom - top;
            if (overlapX <= 4 || overlapY <= 4) {
                continue;
            }
            const centerX = (left + right) / 2;
            const centerY = (top + bottom) / 2;
            if (centerX < 0 || centerX > viewportWidth || centerY < 0 || (centerY > viewportHeight && !positioned)) {
                continue;
            }
            if (isClippedByAncestor(first.element, centerX, centerY) || isClippedByAncestor(second.element, centerX, centerY)) {
                continue;
            }
            const firstDesc = describeElement(first.element);
            const secondDesc = describeElement(second.element);
            const lookupKey = `${firstDesc}||${secondDesc}`;
            if (
                seenOverlapElements.has(lookupKey) ||
                seenTextOccludedPairs.has(lookupKey) ||
                seenTextCollisions.has(lookupKey)
            ) {
                continue;
            }
            if (centerY > viewportHeight) {
                // No hit stack exists below the fold. Require overlapping text line
                // boxes in the same section and report geometry as a warning.
                const group = first.element.closest("article, section, main");
                if (!group || !group.contains(second.element)) continue;
                const lines = element => {
                    const range = document.createRange();
                    range.selectNodeContents(element);
                    return [...range.getClientRects()];
                };
                const other = lines(second.element);
                if (lines(first.element).some(a => other.some(b =>
                    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 &&
                    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4))) {
                    warnings.push({
                        kind: "text-collision", first: firstDesc, second: secondDesc,
                        element: firstDesc, message: "Text overlaps " + secondDesc + " below the fold.",
                        selector: buildCssSelector(first.element),
                        overlap: Math.round(overlapX) + "x" + Math.round(overlapY) + "px",
                    });
                    seenTextCollisions.add(lookupKey);
                }
                continue;
            }
            const hitStack = document.elementsFromPoint(centerX, centerY);
            const hitFirst = hitStack.some((node) => node === first.element || first.element.contains(node));
            const hitSecond = hitStack.some((node) => node === second.element || second.element.contains(node));
            if (hitFirst && hitSecond) {
                seenTextCollisions.add(lookupKey);
                seenTextCollisions.add(`${secondDesc}||${firstDesc}`);
                findings.push({
                    kind: "text-collision",
                    first: firstDesc,
                    second: secondDesc,
                    overlap: `${Math.round(overlapX)}x${Math.round(overlapY)}px`,
                    point: [Math.round(centerX), Math.round(centerY)],
                });
                highlightBoxes.push({
                    label: "TEXT-OVERLAP",
                    left: Math.round(left),
                    top: Math.round(top),
                    width: Math.round(overlapX),
                    height: Math.round(overlapY),
                });
            }
        }
    }

    // bad-control-wrap: compact nav/header/toolbar/tab controls wrapping onto 2+ lines
    const horizontalBars = ctx.select('header, nav, [role="toolbar"], [role="menubar"], [role="tablist"]');
    const reportedWrapControls = new WeakSet();
    for (const bar of horizontalBars) {
        // A long language directory is a wrapping list, not a compact toolbar.
        if (bar.matches("nav") && getRect(bar).height > 180 && bar.querySelectorAll("li").length > 12) continue;
        const controls = [...bar.querySelectorAll('button, [role="button"], [role="tab"], a[href]')].filter(
            (control) => {
                if (!isVisible(control) || reportedWrapControls.has(control)) {
                    return false;
                }
                if (control.querySelector("br, div, p, h1, h2, h3, h4, ul, ol")) {
                    return false;
                }
                const rect = getRect(control);
                return rect.width <= 260 && rect.height <= 72;
            }
        );
        for (const control of controls) {
            const lineCount = countTextLines(control);
            if (lineCount >= 2) {
                reportedWrapControls.add(control);
                const rect = getRect(control);
                findings.push({
                    kind: "bad-control-wrap",
                    element: describeElement(control),
                    message: `Control ${describeElement(control)} wrapped onto ${lineCount} lines inside ${describeElement(bar)}`,
                });
                highlightBoxes.push({ label: "WRAP", ...boxOf(rect) });
            }
        }
    }

    // grid-blowout: static/relative child overflowing an overflow-x: visible card or grid container
    const isContainedByScrollOrClipAncestor = (element) => {
        for (let ancestor = element.parentElement; ancestor && ancestor !== document.body; ancestor = ancestor.parentElement) {
            if (getStyle(ancestor).overflowX !== "visible") {
                return true;
            }
        }
        return false;
    };
    const reportedBlowoutChildren = new WeakSet();
    for (const container of containers) {
        if (!container.matches("section, article, main, aside, div, li")) {
            continue;
        }
        if (getFloatingLayer(container) !== null) {
            continue;
        }
        const containerStyle = getStyle(container);
        if (containerStyle.overflowX !== "visible") {
            continue;
        }
        const containerRect = getRect(container);
        if (containerRect.width < 160 || containerRect.width >= viewportWidth - 4) {
            continue;
        }
        const hasBorder =
            (parseFloat(containerStyle.borderLeftWidth) >= 1 && !isClearColor(containerStyle.borderLeftColor)) ||
            (parseFloat(containerStyle.borderRightWidth) >= 1 && !isClearColor(containerStyle.borderRightColor));
        const isGrid = containerStyle.display === "grid" || containerStyle.display === "inline-grid";
        const ownBg = parseRgba(containerStyle.backgroundColor);
        const parentBg = ownBg?.[3] >= 0.85 && container.parentElement ? compositeEffectiveBackground(container.parentElement) : null;
        const hasDistinctBg =
            ownBg &&
            ownBg[3] >= 0.85 &&
            (!parentBg ||
                Math.abs(ownBg[0] - parentBg[0]) + Math.abs(ownBg[1] - parentBg[1]) + Math.abs(ownBg[2] - parentBg[2]) >= 12);
        if (!hasBorder && !isGrid && !hasDistinctBg) {
            continue;
        }
        for (const child of container.children) {
            if (!isVisible(child) || reportedBlowoutChildren.has(child)) {
                continue;
            }
            const childStyle = getStyle(child);
            if (childStyle.position !== "static" && childStyle.position !== "relative") {
                continue;
            }
            if (childStyle.transform !== "none" || isFullscreenBackdrop(child) || getFloatingLayer(child) !== null) {
                continue;
            }
            const childRect = getRect(child);
            if (childRect.right > containerRect.right + 8 || childRect.left < containerRect.left - 8) {
                if (isContainedByScrollOrClipAncestor(container)) {
                    continue;
                }
                reportedBlowoutChildren.add(child);
                const overflowPx = Math.round(Math.max(childRect.right - containerRect.right, containerRect.left - childRect.left));
                findings.push({
                    kind: "grid-blowout",
                    element: describeElement(child),
                    message: `Child ${describeElement(child)} overflows ${describeElement(container)} by ${overflowPx}px (add min-width: 0 or overflow container)`,
                });
                highlightBoxes.push({ label: "OVERFLOW", ...boxOf(childRect) });
            }
        }
    }

    // asymmetric-sibling-alignment: full-width peer controls in a column drifting 2..8px in left/right/width
    const columnContainers = containers.filter((element) => {
        if (getFloatingLayer(element) !== null) {
            return false;
        }
        if (element.matches("aside")) {
            return true;
        }
        if (element.closest("aside")) {
            return false;
        }
        if (element.matches("main > section")) {
            return true;
        }
        const style = getStyle(element);
        return (style.display === "flex" || style.display === "inline-flex") && style.flexDirection.startsWith("column");
    });
    const hasScaledAncestor = (element) => {
        for (let node = element; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
            const transformValue = getStyle(node).transform;
            if (!transformValue || transformValue === "none") {
                continue;
            }
            if (transformValue.startsWith("matrix3d(")) {
                const values = transformValue.slice(9, -1).split(",").map(Number);
                if (values.length === 16 && (Math.abs(values[0] - 1) > 0.002 || Math.abs(values[5] - 1) > 0.002)) {
                    return true;
                }
            } else if (transformValue.startsWith("matrix(")) {
                const values = transformValue.slice(7, -1).split(",").map(Number);
                if (values.length === 6 && (Math.abs(values[0] - 1) > 0.002 || Math.abs(values[3] - 1) > 0.002)) {
                    return true;
                }
            }
        }
        return false;
    };
    for (const container of columnContainers) {
        const containerRect = getRect(container);
        if (containerRect.width < 160) {
            continue;
        }
        const containerStyle = getStyle(container);
        const paddingLeft = parseFloat(containerStyle.paddingLeft) || 0;
        const paddingRight = parseFloat(containerStyle.paddingRight) || 0;
        const borderLeft = parseFloat(containerStyle.borderLeftWidth) || 0;
        const borderRight = parseFloat(containerStyle.borderRightWidth) || 0;
        const innerWidth = containerRect.width - paddingLeft - paddingRight - borderLeft - borderRight;
        if (innerWidth < 140) {
            continue;
        }
        const fullWidthControls = [...container.querySelectorAll('button, a[href], input:not([type="hidden"])')].filter(
            (control) => {
                if (!isVisible(control) || getFloatingLayer(control) !== null || hasScaledAncestor(control)) {
                    return false;
                }
                if (control.closest('dialog, [role="dialog"], [role="menu"], [role="listbox"], [popover], table')) {
                    return false;
                }
                const rect = getRect(control);
                return rect.width >= innerWidth * 0.8 && rect.width <= containerRect.width + 2 && rect.height <= 96;
            }
        );
        if (fullWidthControls.length < 2) {
            continue;
        }
        let reported = false;
        for (let firstIndex = 0; firstIndex < fullWidthControls.length && !reported; firstIndex += 1) {
            const first = fullWidthControls[firstIndex];
            const firstRect = getRect(first);
            const firstMidY = firstRect.top + firstRect.height / 2;
            for (let secondIndex = firstIndex + 1; secondIndex < fullWidthControls.length; secondIndex += 1) {
                const second = fullWidthControls[secondIndex];
                if (first.contains(second) || second.contains(first)) {
                    continue;
                }
                const secondRect = getRect(second);
                const secondMidY = secondRect.top + secondRect.height / 2;
                if (Math.abs(firstMidY - secondMidY) <= 6) {
                    continue;
                }
                const leftDiff = Math.abs(Math.round(firstRect.left) - Math.round(secondRect.left));
                const rightDiff = Math.abs(Math.round(firstRect.right) - Math.round(secondRect.right));
                const widthDiff = Math.abs(Math.round(firstRect.width) - Math.round(secondRect.width));
                const maxDiff = Math.max(leftDiff, rightDiff, widthDiff);
                if (maxDiff >= 2 && maxDiff <= 8) {
                    reported = true;
                    const detail = `Full-width sibling controls drift inside ${describeElement(container)}: ${describeElement(first)} (${Math.round(firstRect.width)}px, left=${Math.round(firstRect.left)}, right=${Math.round(firstRect.right)}) vs ${describeElement(second)} (${Math.round(secondRect.width)}px, left=${Math.round(secondRect.left)}, right=${Math.round(secondRect.right)})`;
                    if (container.matches("aside") && widthDiff >= 2 && widthDiff <= 8) {
                        findings.push({
                            kind: "asymmetric-sibling-alignment",
                            element: describeElement(container),
                            message: detail,
                        });
                        highlightBoxes.push({ label: "ALIGN", ...boxOf(firstRect) });
                        highlightBoxes.push({ label: "ALIGN", ...boxOf(secondRect) });
                    } else {
                        warnings.push({
                            kind: "asymmetric-sibling-alignment",
                            element: describeElement(container),
                            message: detail,
                        });
                    }
                    break;
                }
            }
        }
    }

    // broken-anchor-link: visible in-page href="#id" pointing to a nonexistent target
    for (const anchor of ctx.select('a[href^="#"]')) {
        const role = (anchor.getAttribute("role") || "").toLowerCase();
        if (
            role === "button" ||
            role === "tab" ||
            anchor.hasAttribute("aria-controls") ||
            anchor.hasAttribute("data-toggle") ||
            anchor.hasAttribute("data-bs-toggle")
        ) {
            continue;
        }
        const rawHref = (anchor.getAttribute("href") || "").trim();
        if (!rawHref || rawHref === "#" || rawHref.startsWith("#/") || rawHref.startsWith("#!")) {
            continue;
        }
        let targetId = rawHref.slice(1);
        try {
            targetId = decodeURIComponent(targetId);
        } catch {
            // Keep raw fragment if percent-decoding fails.
        }
        if (!targetId || targetId.toLowerCase() === "top" || targetId.startsWith(":~:")) {
            continue;
        }
        const hasIdTarget = Boolean(document.getElementById(targetId));
        let hasNameTarget = false;
        if (!hasIdTarget) {
            try {
                const escapedId =
                    typeof CSS !== "undefined" && CSS.escape
                        ? CSS.escape(targetId)
                        : targetId.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
                hasNameTarget = Boolean(ctx.firstMatch(`[name="${escapedId}"]`));
            } catch {
                hasNameTarget = false;
            }
        }
        if (!hasIdTarget && !hasNameTarget) {
            const rect = getRect(anchor);
            findings.push({
                kind: "broken-anchor-link",
                element: describeElement(anchor),
                message: `In-page link "${rawHref}" targets missing id "${targetId}"`,
            });
            highlightBoxes.push({ label: "BAD-LINK", ...boxOf(rect) });
        }
    }

    // click-intercepted: enabled visible interactive control blocked by pointer-events: none or overlay
    const transparentBlocker = (hitNode, control) => {
        // Opacity affects painting, not hit testing. A child can receive the hit
        // even though an ancestor makes the entire surface invisible.
        for (let node = hitNode; node && node !== document.body; node = node.parentElement) {
            if (getStyle(node).opacity === "0") {
                return node.contains(control) ? null : node;
            }
        }
        return null;
    };
    for (const item of interactiveBoxes) {
        const { element, box } = item;
        if (element.disabled || element.getAttribute("aria-disabled") === "true") {
            continue;
        }
        if (box.width <= 4 || box.height <= 4) {
            continue;
        }
        if (box.right < 0 || box.left > viewportWidth || box.bottom < 0 || box.top > viewportHeight) {
            continue;
        }
        if (isScrolledOutsideScrollContainer(element, box)) {
            continue;
        }
        const style = getStyle(element);
        if (style.pointerEvents === "none") {
            const interactiveParent = element.parentElement?.closest("button, a[href], label");
            if (!interactiveParent) {
                findings.push({
                    kind: "click-intercepted",
                    element: describeElement(element),
                    message: `Interactive control ${describeElement(element)} has pointer-events: none with no clickable ancestor`,
                });
                highlightBoxes.push({ label: "BLOCKED", ...boxOf(box) });
            }
            continue;
        }
        const visLeft = Math.max(0, box.left);
        const visRight = Math.min(viewportWidth, box.right);
        const visTop = Math.max(0, box.top);
        const visBottom = Math.min(viewportHeight, box.bottom);
        const visWidth = visRight - visLeft;
        const visHeight = visBottom - visTop;
        if (visWidth < 8 || visHeight < 8) {
            continue;
        }
        const samplePoints = [
            [visLeft + visWidth * 0.5, visTop + visHeight * 0.5],
            [visLeft + visWidth * 0.25, visTop + visHeight * 0.25],
            [visLeft + visWidth * 0.75, visTop + visHeight * 0.25],
            [visLeft + visWidth * 0.25, visTop + visHeight * 0.75],
            [visLeft + visWidth * 0.75, visTop + visHeight * 0.75],
        ];
        const isOwnLabelOrSameLink = (hitNode) => {
            if (!hitNode) {
                return false;
            }
            if (element.labels && [...element.labels].some((labelNode) => labelNode === hitNode || labelNode.contains(hitNode))) {
                return true;
            }
            const sharedLabel = element.closest("label");
            if (sharedLabel && (sharedLabel === hitNode || sharedLabel.contains(hitNode))) {
                return true;
            }
            if (element.matches("a[href]") && hitNode.matches?.("a[href]") && element.href === hitNode.href) {
                return true;
            }
            if (hitNode.closest && element.matches("a[href]")) {
                const hitLink = hitNode.closest("a[href]");
                if (hitLink && hitLink.href === element.href) {
                    return true;
                }
            }
            return false;
        };
        let blockedCount = 0;
        let firstBlocker = null;
        let mixedBlockers = false;
        let ancestorHits = 0;
        let reachableEdge = false;
        // The center is sampled first. A clear edge rules out complete obstruction.
        for (const [sampleX, sampleY] of samplePoints) {
            if (isClippedByAncestor(element, sampleX, sampleY)) {
                blockedCount = -1;
                break;
            }
            const hitNode = document.elementFromPoint(sampleX, sampleY);
            if (!hitNode) {
                break;
            }
            if (hitNode === element || element.contains(hitNode) || isOwnLabelOrSameLink(hitNode)) {
                reachableEdge = blockedCount > 0;
                break;
            }
            const invisibleLayer = transparentBlocker(hitNode, element);
            if (hitNode.contains(element)) {
                ancestorHits += 1;
            } else if (!invisibleLayer) {
                if (!activeModal && isFullscreenBackdrop(hitNode)) {
                    break;
                }
                if (window.scrollY > 2 && !item.isOverlay && isFixedOrStickyOverlay(hitNode)) {
                    break;
                }
                const blockerLayer = getFloatingLayer(hitNode);
                if (blockerLayer && blockerLayer !== item.floatingLayer) {
                    break;
                }
            }
            blockedCount += 1;
            const blocker = invisibleLayer || hitNode;
            firstBlocker ??= blocker;
            if (blocker !== firstBlocker) mixedBlockers = true;
        }
        if (reachableEdge && !mixedBlockers && firstBlocker && getStyle(firstBlocker).opacity === "0" &&
            !firstBlocker.matches("button,a[href],input,select,textarea,label,[role],[onclick],[tabindex]") &&
            !firstBlocker.getAnimations().some(animation=>animation.playState === "running")) {
            const hitTest = probeHitTest(element,firstBlocker,[samplePoints[0]]);
            if (hitTest) warnings.push({
                kind:"click-center-blocked", element:describeElement(element), selector:buildCssSelector(element),
                message:"An invisible layer blocks the center of this control. An edge still responds.",
                hitTest, box:boxOf(box),
            });
        }
        if (blockedCount === samplePoints.length && firstBlocker) {
            const hitTest = mixedBlockers ? null : probeHitTest(element, firstBlocker, samplePoints);
            // Ordinary ancestor hits are ambiguous. Only report a generated
            // layer when changing that pseudo-element alone restores every hit.
            if (ancestorHits && !hitTest) continue;
            const blockerStyle = getStyle(firstBlocker);
            const culprit = ancestorHits ? hitTest.selector : describeElement(firstBlocker);
            const reason = ancestorHits ? "" : ` (z-index: ${blockerStyle.zIndex}, opacity: ${blockerStyle.opacity})`;
            findings.push({
                kind: "click-intercepted",
                element: describeElement(element),
                selector: buildCssSelector(element),
                message: `Control ${describeElement(element)} is covered by ${culprit}${reason}`,
                ...(hitTest ? { hitTest } : {}),
            });
            highlightBoxes.push({ label: "BLOCKED", ...boxOf(box) });
        }
    }

    // transformed-fixed-trap: position: fixed chrome/overlay trapped inside a transformed/filtered/contained ancestor
    for (const element of ctx.anchored) {
        const style = getStyle(element);
        if (style.position !== "fixed") {
            continue;
        }
        const rect = getRect(element);
        if (rect.width < 24 || rect.height < 24) {
            continue;
        }
        let trappingAncestor = null;
        let trapReason = "";
        for (let node = element.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
            const ancestorStyle = getStyle(node);
            if (ancestorStyle.transform && ancestorStyle.transform !== "none") {
                trappingAncestor = node;
                trapReason = "transform";
                break;
            }
            if (ancestorStyle.filter && ancestorStyle.filter !== "none") {
                trappingAncestor = node;
                trapReason = "filter";
                break;
            }
            if (ancestorStyle.perspective && ancestorStyle.perspective !== "none") {
                trappingAncestor = node;
                trapReason = "perspective";
                break;
            }
            if (ancestorStyle.backdropFilter && ancestorStyle.backdropFilter !== "none") {
                trappingAncestor = node;
                trapReason = "backdrop-filter";
                break;
            }
            const containValue = ancestorStyle.contain || "";
            if (/\b(paint|layout|strict|content)\b/.test(containValue)) {
                trappingAncestor = node;
                trapReason = `contain: ${containValue}`;
                break;
            }
        }
        if (!trappingAncestor) {
            continue;
        }
        const ancestorRect = getRect(trappingAncestor);
        const materiallySmallerOrOffset =
            ancestorRect.width < viewportWidth - 20 ||
            ancestorRect.height < viewportHeight - 20 ||
            Math.abs(ancestorRect.top) > 10 ||
            Math.abs(ancestorRect.left) > 10;
        if (!materiallySmallerOrOffset) {
            continue;
        }
        const isOverlayRole = element.matches(
            'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], header, footer, nav, [role="banner"], .modal, .backdrop, .drawer, .toast'
        );
        const ancestorStyle = getStyle(trappingAncestor);
        const ancestorClipsX = ancestorStyle.overflowX === "hidden" || ancestorStyle.overflowX === "clip";
        const ancestorClipsY = ancestorStyle.overflowY === "hidden" || ancestorStyle.overflowY === "clip";
        const spansAncestor =
            rect.width >= ancestorRect.width * 0.85 && rect.height >= ancestorRect.height * 0.85;
        const clippedByAncestor =
            (ancestorClipsX && (rect.left < ancestorRect.left - 4 || rect.right > ancestorRect.right + 4)) ||
            (ancestorClipsY && (rect.top < ancestorRect.top - 4 || rect.bottom > ancestorRect.bottom + 4));
        const isDropdownInStickyHeader =
            !isOverlayRole &&
            !clippedByAncestor &&
            !spansAncestor &&
            trappingAncestor.matches("header, nav") &&
            (ancestorStyle.position === "fixed" || ancestorStyle.position === "sticky");
        if (isDropdownInStickyHeader) {
            continue;
        }
        if (isOverlayRole || spansAncestor || clippedByAncestor) {
            findings.push({
                kind: "transformed-fixed-trap",
                element: describeElement(element),
                message: `Fixed element ${describeElement(element)} is trapped inside ${describeElement(trappingAncestor)} (${trapReason}), breaking viewport anchoring`,
            });
            highlightBoxes.push({ label: "FIXED-TRAP", ...boxOf(rect) });
        }
    }

    // stacking-context-clip: floating popup/menu/dropdown/tooltip clipped >12px by overflow: hidden|clip ancestor
    const seenClippedPopups = new WeakSet();
    for (const element of allElements) {
        if (seenClippedPopups.has(element)) {
            continue;
        }
        const style = getStyle(element);
        const positioned = style.position === "absolute" || style.position === "fixed";
        const zIndex = positioned ? parseInt(style.zIndex, 10) : NaN;
        const matchesPopupRole = element.matches(
            '[role="menu"], [role="listbox"], [role="tooltip"], [popover], .dropdown, .dropdown-menu, .popover'
        );
        const isPositionedOverlay =
            (style.position === "absolute" || style.position === "fixed") && Number.isFinite(zIndex) && zIndex >= 10;
        if (!matchesPopupRole && !isPositionedOverlay) {
            continue;
        }
        const rect = getRect(element);
        if (rect.height < 24 || rect.width < 24) {
            continue;
        }
        if (style.position === "fixed" && rect.width >= viewportWidth - 4 && rect.height >= viewportHeight - 4) {
            continue;
        }
        for (let node = element.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
            const ancestorStyle = getStyle(node);
            const clipsX = ancestorStyle.overflowX === "hidden" || ancestorStyle.overflowX === "clip";
            const clipsY = ancestorStyle.overflowY === "hidden" || ancestorStyle.overflowY === "clip";
            if (!clipsX && !clipsY) {
                continue;
            }
            const ancestorRect = getRect(node);
            if (ancestorRect.width < 10 || ancestorRect.height < 10) {
                continue;
            }
            const overflowBottom = clipsY ? rect.bottom - ancestorRect.bottom : 0;
            const overflowTop = clipsY ? ancestorRect.top - rect.top : 0;
            const overflowRight = clipsX ? rect.right - ancestorRect.right : 0;
            const overflowLeft = clipsX ? ancestorRect.left - rect.left : 0;
            const maxClip = Math.max(overflowBottom, overflowTop, overflowRight, overflowLeft);
            if (maxClip > 12) {
                seenClippedPopups.add(element);
                findings.push({
                    kind: "stacking-context-clip",
                    element: describeElement(element),
                    message: `Floating popup ${describeElement(element)} is clipped by ${Math.round(maxClip)}px inside overflow-hidden ancestor ${describeElement(node)}`,
                });
                highlightBoxes.push({ label: "CLIP-POP", ...boxOf(rect) });
                break;
            }
        }
    }

    // empty-layout-pane: large empty aside/nav/section or modal column with zero content
    const decorativePanePattern = /(spacer|backdrop|overlay|orb|glow|placeholder|skeleton|bg[-_])/i;
    const contentDescendantSelector =
        'img, svg, canvas, video, iframe, input, textarea, select, button, a[href], [role="button"], [role="img"]';
    const hasDistinctPaneSurface = (pane, parent) => {
        const style = getStyle(pane);
        const parentStyle = parent ? getStyle(parent) : null;
        const paneBg = parseRgba(style.backgroundColor);
        const parentBg = parentStyle ? parseRgba(parentStyle.backgroundColor) : null;
        if (paneBg && paneBg[3] > 0.25) {
            if (!parentBg || parentBg[3] <= 0.25) {
                return true;
            }
            const colorDiff =
                Math.abs(paneBg[0] - parentBg[0]) +
                Math.abs(paneBg[1] - parentBg[1]) +
                Math.abs(paneBg[2] - parentBg[2]);
            if (colorDiff > 10) {
                return true;
            }
        }
        const hasBorderEdge =
            (parseFloat(style.borderRightWidth) >= 1 && !isClearColor(style.borderRightColor)) ||
            (parseFloat(style.borderLeftWidth) >= 1 && !isClearColor(style.borderLeftColor)) ||
            (parseFloat(style.borderTopWidth) >= 1 && !isClearColor(style.borderTopColor)) ||
            (parseFloat(style.borderBottomWidth) >= 1 && !isClearColor(style.borderBottomColor));
        return hasBorderEdge;
    };
    const isContentBearingSibling = (sibling) => {
        if (!isVisible(sibling)) {
            return false;
        }
        if ((sibling.innerText || sibling.textContent || "").trim().length > 0) {
            return true;
        }
        return Boolean(sibling.querySelector(contentDescendantSelector));
    };
    for (const element of ctx.select('aside, nav, section, :is(main, [role="main"], dialog[open], [role="dialog"], [aria-modal="true"]) > *')) {
        if (element.matches("html, body")) continue;
        const isSemanticPane = element.matches("aside, nav, section");
        const parent = element.parentElement;
        if (!parent || parent === document.body) {
            continue;
        }
        const parentStyle = getStyle(parent);
        const isColumnInLayout =
            parent.matches('main, [role="main"], dialog[open], [role="dialog"], [aria-modal="true"]') &&
            (parentStyle.display.includes("flex") || parentStyle.display.includes("grid"));
        if (!isSemanticPane && !isColumnInLayout) {
            continue;
        }
        if (element.getAttribute("role") === "presentation" || element.getAttribute("aria-hidden") === "true") {
            continue;
        }
        const style = getStyle(element);
        if (style.pointerEvents === "none" || style.backgroundImage !== "none") {
            continue;
        }
        const classText = typeof element.className === "string" ? element.className : "";
        if (decorativePanePattern.test(`${element.id || ""} ${classText}`)) {
            continue;
        }
        const rect = getRect(element);
        const parentRect = getRect(parent);
        if (rect.width < 120 || rect.height < 120 || parentRect.width < 280) {
            continue;
        }
        const widthRatio = rect.width / parentRect.width;
        if (widthRatio < 0.2 || widthRatio > 0.85) {
            continue;
        }
        if ((element.innerText || element.textContent || "").trim().length > 0) {
            continue;
        }
        const hasVisibleMediaOrControl = [...element.querySelectorAll(contentDescendantSelector)].some((node) =>
            isVisible(node)
        );
        if (hasVisibleMediaOrControl) {
            continue;
        }
        const hasContentSibling = [...parent.children].some((child) => child !== element && isContentBearingSibling(child));
        if (!hasContentSibling) {
            continue;
        }
        if (!isSemanticPane && !hasDistinctPaneSurface(element, parent)) {
            continue;
        }
        findings.push({
            kind: "empty-layout-pane",
            element: describeElement(element),
            message: `Empty layout pane ${describeElement(element)} occupies ${Math.round(rect.width)}x${Math.round(rect.height)}px (${Math.round(widthRatio * 100)}% of parent) with zero visible content`,
        });
        highlightBoxes.push({ label: "EMPTY-PANE", ...boxOf(rect) });
    }

    // vertical-align-drift: Mode A checks unaligned flex nowrap boxes; Mode B checks inline/mixed-font text range & icon baselines
    const verticalDriftSeen = new Set();
    const pushVerticalDrift = (container, targetElement, targetRect, message) => {
        if (alignDriftWarnings >= 3 || verticalDriftSeen.has(container)) {
            return;
        }
        if (isRuleIgnoredOnElement(container, "vertical-align-drift") || isRuleIgnoredOnElement(targetElement, "vertical-align-drift")) {
            return;
        }
        verticalDriftSeen.add(container);
        alignDriftWarnings += 1;
        warnings.push({
            kind: "vertical-align-drift",
            element: describeElement(targetElement),
            selector: buildCssSelector(targetElement),
            box: boxOf(targetRect),
            message,
        });
    };

    const measureSingleLineTextRange = (element) => {
        if (element.matches("sup, sub, svg, img, input, select, textarea, script, style")) {
            return null;
        }
        const walker = element.childElementCount ? document.createTreeWalker(element, NodeFilter.SHOW_TEXT) : null;
        let node = walker ? walker.nextNode() : element.firstChild;
        while (node) {
            const textValue = node.nodeValue || "";
            if (node.nodeType === 3 && textValue.trim().length > 0) {
                const parent = node.parentElement;
                if (parent && !parent.closest('sup, sub, [aria-hidden="true"], [hidden]')) {
                    const parentStyle = getStyle(parent);
                    if (
                        parentStyle.display !== "none" &&
                        parentStyle.visibility !== "hidden" &&
                        parentStyle.position !== "absolute" &&
                        parentStyle.position !== "fixed" &&
                        parentStyle.verticalAlign !== "super" &&
                        parentStyle.verticalAlign !== "sub"
                    ) {
                        const clientRects = textRects(node);
                        if (clientRects.length === 1) {
                            const rect = clientRects[0];
                            const fontSize = parseFloat(parentStyle.fontSize) || 14;
                            if (rect.width >= 4 && rect.height >= 8 && rect.height <= 34 && rect.height <= fontSize * 1.9) {
                                return {
                                    kind: "text",
                                    top: rect.top,
                                    bottom: rect.bottom,
                                    midY: rect.top + rect.height / 2,
                                    left: rect.left,
                                    right: rect.right,
                                    height: rect.height,
                                    fontSize,
                                    element: parent,
                                    rect,
                                };
                            }
                        }
                    }
                }
            }
            node = walker ? walker.nextNode() : node.nextSibling;
        }
        return null;
    };

    let alignDriftWarnings = 0;
    for (const container of groups) {
        if (alignDriftWarnings >= 3) {
            break;
        }
        if (container.matches("pre, code, textarea, script, style, svg")) {
            continue;
        }
        const style = getStyle(container);
        const containerRect = getRect(container);
        const isFlexRow =
            (style.display === "flex" || style.display === "inline-flex") &&
            style.flexDirection.startsWith("row") &&
            style.flexWrap === "nowrap";

        // Mode A: unaligned flex nowrap row (missing align-items: center/baseline)
        if (
            isFlexRow &&
            style.alignItems !== "center" &&
            style.alignItems !== "baseline" &&
            containerRect.height >= 24 &&
            containerRect.height <= 56
        ) {
            const flexChildren = [...container.children].filter((child) => {
                if (!isVisible(child)) {
                    return false;
                }
                const childStyle = getStyle(child);
                if (childStyle.position === "absolute" || childStyle.position === "fixed") {
                    return false;
                }
                const childRect = getRect(child);
                return childRect.height > 2 && childRect.height <= 34;
            });
            if (flexChildren.length >= 2 && flexChildren.length <= 5) {
                const rects = flexChildren.map((child) => getRect(child));
                const midYs = rects.map((rect) => rect.top + rect.height / 2);
                const heights = rects.map((rect) => rect.height);
                const midDrift = Math.max(...midYs) - Math.min(...midYs);
                const heightDelta = Math.max(...heights) - Math.min(...heights);
                const hasTopPinnedShortChild = rects.some(
                    (rect) => rect.top - containerRect.top <= 2 && rect.height <= Math.max(...heights) - 6
                );
                if (midDrift >= 5 && (heightDelta >= 6 || hasTopPinnedShortChild)) {
                    pushVerticalDrift(
                        container,
                        container,
                        containerRect,
                        `Row items drift ${Math.round(midDrift)}px vertically inside ${describeElement(container)} (align-items: ${style.alignItems})`
                    );
                    continue;
                }
            }
        }

        // Mode B: single-line mixed-font text glyph range & inline icon vertical drift
        const isInlineGrid = style.display === "inline-grid";
        const isStandardRow = container.matches("div, p, li, a, button, header, span, nav, dt, dd");
        if (!isFlexRow && !isInlineGrid && !isStandardRow) {
            continue;
        }
        if (containerRect.height < 14 || containerRect.height > 56) {
            continue;
        }
        const visibleChildren = [...container.children].filter((child) => {
            if (!isVisible(child)) {
                return false;
            }
            const childStyle = getStyle(child);
            if (childStyle.position === "absolute" || childStyle.position === "fixed") {
                return false;
            }
            return childStyle.verticalAlign !== "super" && childStyle.verticalAlign !== "sub";
        });
        if (visibleChildren.length < 2 || visibleChildren.length > 10) {
            continue;
        }
        const measuredItems = [];
        for (const child of visibleChildren) {
            if (child.matches('svg, img, [role="img"]')) {
                const iconRect = getRect(child);
                if (iconRect.width >= 10 && iconRect.width <= 24 && iconRect.height >= 10 && iconRect.height <= 24) {
                    measuredItems.push({
                        kind: "icon",
                        top: iconRect.top,
                        bottom: iconRect.bottom,
                        midY: iconRect.top + iconRect.height / 2,
                        left: iconRect.left,
                        right: iconRect.right,
                        height: iconRect.height,
                        element: child,
                        rect: iconRect,
                    });
                    continue;
                }
            }
            const textMetric = measureSingleLineTextRange(child);
            if (textMetric) {
                measuredItems.push(textMetric);
            }
        }
        if (measuredItems.length < 2) {
            continue;
        }
        measuredItems.sort((first, second) => first.left - second.left);
        for (let index = 0; index < measuredItems.length - 1; index += 1) {
            const first = measuredItems[index];
            const second = measuredItems[index + 1];
            const horizontalGap = second.left - first.right;
            if (horizontalGap < -4 || horizontalGap > 64) {
                continue;
            }
            if (Math.abs(first.midY - second.midY) >= 14) {
                continue;
            }
            if (Math.abs(first.midY - second.midY) < 2.5) continue;
            if (isRuleIgnoredOnElement(first.element, "vertical-align-drift") || isRuleIgnoredOnElement(second.element, "vertical-align-drift")) {
                continue;
            }
            if (first.kind === "text" && second.kind === "text") {
                const fontRatio = Math.max(first.fontSize, second.fontSize) / Math.max(1, Math.min(first.fontSize, second.fontSize));
                if (fontRatio > 1.35) {
                    continue;
                }
                const midDrift = Math.abs(first.midY - second.midY);
                const topDrift = Math.abs(first.top - second.top);
                const bottomDrift = Math.abs(first.bottom - second.bottom);
                if (midDrift >= 2.5 && topDrift >= 1.5 && bottomDrift >= 1.5) {
                    pushVerticalDrift(
                        container,
                        second.element,
                        second.rect,
                        `Inline text "${readNormalizedLabel(first.element).slice(0, 24)}" and "${readNormalizedLabel(second.element).slice(0, 24)}" drift ${midDrift.toFixed(1)}px vertically (baseline ${bottomDrift.toFixed(1)}px) inside ${describeElement(container)}`
                    );
                    break;
                }
            } else if (horizontalGap <= 16) {
                const iconItem = first.kind === "icon" ? first : second;
                const textItem = first.kind === "text" ? first : second;
                const midDrift = Math.abs(iconItem.midY - textItem.midY);
                if (midDrift >= 3.5) {
                    pushVerticalDrift(
                        container,
                        iconItem.element,
                        iconItem.rect,
                        `Icon and text "${readNormalizedLabel(textItem.element).slice(0, 24)}" drift ${midDrift.toFixed(1)}px vertically inside ${describeElement(container)}`
                    );
                    break;
                }
            }
        }
    }

    // column-action-misaligned: stacked sibling rows (>= 3) whose rightmost action button zig-zags horizontally
    let columnWarnings = 0;
    for (const container of groups) {
        if (columnWarnings >= 2) {
            break;
        }
        if (!container.matches("ul, ol, div, section, tbody")) {
            continue;
        }
        const rows = [...container.children].filter((row) => {
            if (!isVisible(row)) {
                return false;
            }
            const rect = getRect(row);
            return rect.width >= 240 && rect.height >= 28 && rect.height <= 96;
        });
        if (rows.length < 3) {
            continue;
        }
        const rowRects = rows.map((row) => getRect(row));
        const rowWidths = rowRects.map((rect) => rect.width);
        if (Math.max(...rowWidths) - Math.min(...rowWidths) > 4) {
            continue;
        }
        let verticallyStacked = true;
        for (let index = 1; index < rowRects.length; index += 1) {
            if (rowRects[index].top < rowRects[index - 1].bottom - 4) {
                verticallyStacked = false;
                break;
            }
        }
        if (!verticallyStacked) {
            continue;
        }
        const rightActions = [];
        for (let index = 0; index < rows.length; index += 1) {
            const rowRect = rowRects[index];
            const controls = [...rows[index].querySelectorAll('button, a[href], [role="button"]')].filter((control) => {
                if (!isVisible(control)) {
                    return false;
                }
                const rect = getRect(control);
                return rect.width <= 140 && rect.left >= rowRect.left + rowRect.width * 0.5;
            });
            if (controls.length === 0) {
                continue;
            }
            controls.sort((first, second) => getRect(second).right - getRect(first).right);
            rightActions.push({ element: controls[0], rect: getRect(controls[0]) });
        }
        if (rightActions.length < 3) {
            continue;
        }
        const heights = rightActions.map((item) => item.rect.height);
        if (Math.max(...heights) - Math.min(...heights) > 4) {
            continue;
        }
        const lefts = rightActions.map((item) => item.rect.left);
        const rights = rightActions.map((item) => item.rect.right);
        const leftDrift = Math.max(...lefts) - Math.min(...lefts);
        const rightDrift = Math.max(...rights) - Math.min(...rights);
        if (leftDrift >= 6 && rightDrift >= 6) {
            columnWarnings += 1;
            warnings.push({
                kind: "column-action-misaligned",
                element: describeElement(container),
                message: `Rightmost action buttons misalign across ${rightActions.length} stacked rows inside ${describeElement(container)} (left drift ${Math.round(leftDrift)}px, right drift ${Math.round(rightDrift)}px)`,
            });
        }
    }

    // destructive-cta-adjacent: destructive action crowded next to a primary confirm CTA
    const destructiveStrictPattern = /\b(?:delete|destroy|erase|wipe|revoke|purge|terminate|close account|cancel subscription|delete account)\b/i;
    const destructiveRemovePattern = /^remove(?:\s+(?:account|project|workspace|member|key|token|user|team))?$/i;
    const destructiveBenignExclude = /\b(?:remove filter|remove tag|remove chip|remove item|remove row|clear filter)\b/i;
    const confirmCtaPattern = /\b(?:save|confirm|submit|publish|deploy|create|apply|checkout|pay|complete|continue)\b/i;
    const confirmBenignExclude = /\b(?:save for later|save draft|cancel|close|back|dismiss)\b/i;
    const classifyCtaRole = (element) => {
        const label = readNormalizedLabel(element);
        if (!label || label.length > 28) {
            return "";
        }
        if (destructiveBenignExclude.test(label)) {
            return "";
        }
        if (destructiveStrictPattern.test(label) || destructiveRemovePattern.test(label)) {
            return "destructive";
        }
        if (confirmBenignExclude.test(label)) {
            return "";
        }
        if (confirmCtaPattern.test(label)) {
            return "confirm";
        }
        return "";
    };
    const rgbDistance = (firstColor, secondColor) => {
        if (!firstColor || !secondColor) {
            return 0;
        }
        return (
            Math.abs(firstColor[0] - secondColor[0]) +
            Math.abs(firstColor[1] - secondColor[1]) +
            Math.abs(firstColor[2] - secondColor[2])
        );
    };
    const resolveEffectiveButtonSurface = (element) => {
        const style = getStyle(element);
        const bg = compositeEffectiveBackground(element);
        const fg = parseRgba(style.color);
        return { bg, fg };
    };
    let destructiveWarnings = 0;
    const checkedDestructivePairs = new Set();
    for (const container of groups) {
        if (destructiveWarnings >= 3) {
            break;
        }
        if (lacksPeers(container)) continue;
        if (!isVisible(container)) {
            continue;
        }
        const style = getStyle(container);
        const isHorizontalRow =
            (style.display === "flex" || style.display === "inline-flex") && style.flexDirection.startsWith("row");
        const isActionContainer =
            isHorizontalRow || container.matches("footer, dialog, [role='dialog'], [role='alertdialog']");
        if (!isActionContainer) {
            continue;
        }
        const controls = [...container.children].filter((child) => {
            if (!isVisible(child)) {
                return false;
            }
            if (!child.matches('button, [role="button"], a.btn, input[type="submit"], input[type="button"]')) {
                return false;
            }
            return Boolean(classifyCtaRole(child));
        });
        if (controls.length < 2) {
            continue;
        }
        const items = controls.map((control) => ({
            element: control,
            rect: getRect(control),
            role: classifyCtaRole(control),
            label: readNormalizedLabel(control),
        }));
        items.sort((first, second) => first.rect.left - second.rect.left);
        for (let index = 0; index < items.length - 1; index += 1) {
            if (destructiveWarnings >= 3) {
                break;
            }
            const first = items[index];
            const second = items[index + 1];
            if (first.role === second.role) {
                continue;
            }
            const firstMidY = first.rect.top + first.rect.height / 2;
            const secondMidY = second.rect.top + second.rect.height / 2;
            if (Math.abs(firstMidY - secondMidY) > 6) {
                continue;
            }
            const gap = second.rect.left - first.rect.right;
            if (gap < 0 || gap > 12) {
                continue;
            }
            if (
                isRuleIgnoredOnElement(first.element, "destructive-cta-adjacent") ||
                isRuleIgnoredOnElement(second.element, "destructive-cta-adjacent")
            ) {
                continue;
            }
            const pairKey = `${buildCssSelector(first.element)}|${buildCssSelector(second.element)}`;
            if (checkedDestructivePairs.has(pairKey)) {
                continue;
            }
            const firstSurface = resolveEffectiveButtonSurface(first.element);
            const secondSurface = resolveEffectiveButtonSurface(second.element);
            const bgDelta = rgbDistance(firstSurface.bg, secondSurface.bg);
            const fgDelta = rgbDistance(firstSurface.fg, secondSurface.fg);
            const visuallySimilar = bgDelta <= 36 && fgDelta <= 36;
            if (gap <= 6 || visuallySimilar) {
                checkedDestructivePairs.add(pairKey);
                destructiveWarnings += 1;
                const destructiveItem = first.role === "destructive" ? first : second;
                const confirmItem = first.role === "confirm" ? first : second;
                warnings.push({
                    kind: "destructive-cta-adjacent",
                    element: describeElement(destructiveItem.element),
                    selector: buildCssSelector(destructiveItem.element),
                    box: boxOf(destructiveItem.rect),
                    message: `Destructive button "${destructiveItem.label}" sits only ${Math.round(gap)}px from "${confirmItem.label}"${visuallySimilar ? " with similar visual styling" : ""}`,
                });
            }
        }
    }

    // Only flag a connected, explicitly controlled panel after its transition.
    for (const trigger of ctx.select('button[aria-expanded="true"][aria-controls], [role="button"][aria-expanded="true"][aria-controls]')) {
        const id = trigger.getAttribute("aria-controls").trim();
        if (!id || /\s/.test(id) || trigger.disabled || trigger.closest('[inert],[aria-disabled="true"]')) continue;
        const panel = document.getElementById(id);
        if (!panel || panel === trigger || !panel.matches('[hidden],dialog:not([open]),[role="region"],[role="menu"],[role="listbox"],[role="dialog"]')) continue;
        if (getStyle(panel).display !== "none" || panel.getAnimations({subtree:true}).length ||
            trigger.getAnimations().some(animation=>animation.playState==="running")) continue;
        if (document.querySelectorAll("#"+CSS.escape(id)).length !== 1) continue;
        warnings.push({
            kind:"expanded-panel-hidden", element:describeElement(trigger), selector:buildCssSelector(trigger),
            box:boxOf(getRect(trigger)), message:"This control reports an expanded panel, but the panel is still hidden.",
        });
    }

    // double-leading-icon: collapsible disclosure buttons stacking 2+ small SVG icons before the first text node
    let doubleIconWarnings = 0;
    for (const button of ctx.select("[aria-expanded]")) {
        if (doubleIconWarnings >= 3) {
            break;
        }
        if (!button.matches('button[aria-expanded], [role="button"][aria-expanded]') || !isVisible(button)) {
            continue;
        }
        if (isRuleIgnoredOnElement(button, "double-leading-icon")) {
            continue;
        }
        const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        let firstTextLeft = null;
        let textNode = walker.nextNode();
        while (textNode) {
            if ((textNode.nodeValue || "").trim().length > 0) {
                const parent = textNode.parentElement;
                if (parent && !parent.closest('.sr-only, [aria-hidden="true"], [hidden]')) {
                    const parentStyle = getStyle(parent);
                    const isVisuallyHidden =
                        parentStyle.display === "none" ||
                        parentStyle.visibility === "hidden" ||
                        parentStyle.clip === "rect(0px, 0px, 0px, 0px)" ||
                        parentStyle.clipPath === "inset(50%)";
                    if (!isVisuallyHidden) {
                        const range = document.createRange();
                        range.selectNodeContents(textNode);
                        const rect = range.getBoundingClientRect();
                        if (rect.width > 1 && rect.height > 1) {
                            firstTextLeft = rect.left;
                            break;
                        }
                    }
                }
            }
            textNode = walker.nextNode();
        }
        if (firstTextLeft === null) {
            continue;
        }
        const leadingIcons = [];
        const svgs = button.querySelectorAll("svg");
        for (const svg of svgs) {
            if (svg.parentElement && svg.parentElement.closest("svg")) {
                continue;
            }
            const svgStyle = getStyle(svg);
            if (svgStyle.display === "none" || svgStyle.visibility === "hidden" || parseFloat(svgStyle.opacity) === 0) {
                continue;
            }
            const svgRect = getRect(svg);
            if (svgRect.width <= 1 || svgRect.height <= 1 || svgRect.width > 22 || svgRect.height > 22) {
                continue;
            }
            if (svgRect.right <= firstTextLeft + 2) {
                leadingIcons.push(svgRect);
            }
        }
        if (leadingIcons.length < 2) {
            continue;
        }
        leadingIcons.sort((first, second) => first.left - second.left);
        for (let index = 0; index < leadingIcons.length - 1; index += 1) {
            const iconGap = leadingIcons[index + 1].left - leadingIcons[index].right;
            if (iconGap <= 16) {
                doubleIconWarnings += 1;
                warnings.push({
                    kind: "double-leading-icon",
                    element: describeElement(button),
                    selector: buildCssSelector(button),
                    box: boxOf(getRect(button)),
                    message: `Collapsible control ${describeElement(button)} stacks ${leadingIcons.length} leading icons before its label`,
                });
                break;
            }
        }
    }

    // nested-modal: 2+ distinct modal dialogs open simultaneously (excluding double-wrapper same-frame markup)
    const openModalList = Array.isArray(activeModals) ? activeModals : [];
    if (openModalList.length >= 2) {
        const distinctModals = [];
        for (const candidateModal of openModalList) {
            const candidateRect = getRect(candidateModal);
            const isDoubleWrapper = openModalList.some((outerModal) => {
                if (outerModal === candidateModal || !outerModal.contains(candidateModal)) {
                    return false;
                }
                const outerRect = getRect(outerModal);
                return (
                    Math.abs(outerRect.width - candidateRect.width) <= 32 &&
                    Math.abs(outerRect.height - candidateRect.height) <= 32
                );
            });
            if (!isDoubleWrapper) {
                distinctModals.push(candidateModal);
            }
        }
        if (distinctModals.length >= 2) {
            const topModal = distinctModals[distinctModals.length - 1];
            if (!isRuleIgnoredOnElement(topModal, "nested-modal")) {
                warnings.push({
                    kind: "nested-modal",
                    element: describeElement(topModal),
                    selector: buildCssSelector(topModal),
                    box: boxOf(getRect(topModal)),
                    message: `${distinctModals.length} modals are open simultaneously (nested modal stack); flatten into one modal or inline controls`,
                });
            }
        }
    }

    // narrow-row-hit-target: repeated list rows where only a small trailing View/Open link is clickable while the row body is inert
    const actionVerbPattern = /\b(delete|remove|add|create|new|upload|download|copy|edit|install|connect|disconnect|subscribe|upgrade|buy|pay|back\s*up|backup|share|export|import|reset|revoke|cancel|archive|restore|save|submit|retry|refresh|toggle|enable|disable|sign\s*out|log\s*out)\b/i;
    const drillInPattern = /^(view|open|details?|inspect|show|see(?:\s+more)?|more|go|›|»|→|>)$/i;
    const isNarrowRowVerticalStack = (children) => {
        if (children.length < 3) {
            return false;
        }
        const firstRect = getRect(children[0]);
        if (firstRect.width < 260 || firstRect.height < 36 || firstRect.height > 120) {
            return false;
        }
        let previousTop = firstRect.top;
        for (let rowIndex = 1; rowIndex < children.length; rowIndex += 1) {
            const rowRect = getRect(children[rowIndex]);
            if (Math.abs(rowRect.width - firstRect.width) > 24 || rowRect.height < 36 || rowRect.height > 120) {
                return false;
            }
            if (rowRect.top < previousTop + 20) {
                return false;
            }
            previousTop = rowRect.top;
        }
        return true;
    };
    let narrowRowWarnings = 0;
    const reportedNarrowRowContainers = new Set();
    for (const container of groups) {
        if (narrowRowWarnings >= 3) {
            break;
        }
        if (isRuleIgnoredOnElement(container, "narrow-row-hit-target")) {
            continue;
        }
        let candidateRows = [];
        if (container.matches('ul, ol, [role="list"]')) {
            candidateRows = [...container.children].filter((child) => child.matches('li, [role="listitem"]') && isVisible(child));
        } else if (container.matches("tbody")) {
            const tableRows = [...container.children].filter((child) => child.matches("tr") && isVisible(child));
            if (tableRows.length >= 3 && tableRows.every((row) => row.querySelectorAll(":scope > td").length <= 2)) {
                candidateRows = tableRows;
            }
        } else if (container.matches("div, section, main, article")) {
            const stackRows = [...container.children].filter((child) => child.matches("div, article") && isVisible(child));
            if (isNarrowRowVerticalStack(stackRows)) {
                candidateRows = stackRows;
            }
        }
        if (candidateRows.length < 3) {
            continue;
        }
        const qualifyingRows = [];
        for (const row of candidateRows) {
            if (row.matches('a[href], button, [role="button"], [role="link"]')) {
                continue;
            }
            if (row.getAttribute("tabindex") === "0" || getStyle(row).cursor === "pointer") {
                continue;
            }
            const rowRect = getRect(row);
            if (rowRect.width < 260 || rowRect.height < 36 || rowRect.height > 120) {
                continue;
            }
            const controls = [...row.querySelectorAll('a[href], button, [role="button"], input:not([type="hidden"]), select, textarea')].filter(isVisible);
            if (controls.length !== 1) {
                continue;
            }
            const control = controls[0];
            if (control.matches("input, select, textarea")) {
                continue;
            }
            const controlRect = getRect(control);
            if (controlRect.width > 110 || controlRect.width >= rowRect.width * 0.3) {
                continue;
            }
            if (controlRect.left < rowRect.left + rowRect.width * 0.55) {
                continue;
            }
            const sampleX = Math.min(rowRect.left + 32, controlRect.left - 24);
            const sampleY = rowRect.top + rowRect.height / 2;
            if (sampleX > 0 && sampleX < viewportWidth && sampleY > 0 && sampleY < viewportHeight) {
                const hitStack = document.elementsFromPoint(sampleX, sampleY);
                const rowBodyClickable = hitStack.some(
                    (hitNode) =>
                        hitNode === control ||
                        (typeof hitNode.matches === "function" && hitNode.matches('a[href], button, [role="button"], [role="link"]'))
                );
                if (rowBodyClickable) {
                    continue;
                }
            }
            const controlLabel = readNormalizedLabel(control);
            if (actionVerbPattern.test(controlLabel)) {
                continue;
            }
            const isDrillInIntent =
                control.matches("a[href]") ||
                drillInPattern.test(controlLabel) ||
                (controlLabel.length === 0 && Boolean(control.querySelector("svg")));
            if (!isDrillInIntent) {
                continue;
            }
            qualifyingRows.push({ row, control, rowRect, controlLabel });
        }
        if (qualifyingRows.length < 3) {
            continue;
        }
        const containerKey = describeElement(container);
        if (reportedNarrowRowContainers.has(containerKey)) {
            continue;
        }
        reportedNarrowRowContainers.add(containerKey);
        narrowRowWarnings += 1;
        const sampleRow = qualifyingRows[0];
        const sampleText = sampleRow.controlLabel ? `"${sampleRow.controlLabel}"` : "icon trigger";
        warnings.push({
            kind: "narrow-row-hit-target",
            element: containerKey,
            selector: buildCssSelector(sampleRow.control),
            box: boxOf(sampleRow.rowRect),
            message: `${qualifyingRows.length}/${candidateRows.length} rows are inert except a small trailing ${sampleText} target; make the full row clickable`,
        });
    }
}
