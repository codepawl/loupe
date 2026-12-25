export function runSpacingDetectors(ctx) {
    const {
        getStyle,
        getRect,
        isVisible,
        isClearColor,
        describeElement,
        boxOf,
        viewportWidth,
        getFloatingLayer,
        activeModal,
        allElements,
        interactive,
        findings,
        warnings,
        highlightBoxes,
    } = ctx;

    // backdrop-gap: capped/letterboxed full-bleed decorative backdrop wrappers or unfitted media children
    // Note: decorative backdrops routinely carry aria-hidden="true", so scan raw DOM elements when no modal is open.
    const isRenderedBackdrop = (element) => {
        if (!element || element.closest('[hidden], [hidden="until-found"]')) {
            return false;
        }
        const style = getStyle(element);
        if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
            return false;
        }
        const box = getRect(element);
        return box.width > 1 && box.height > 1;
    };
    const flaggedBackdrops = new WeakSet();
    const isInsideFlaggedBackdrop = (element) => {
        for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
            if (flaggedBackdrops.has(ancestor)) {
                return true;
            }
        }
        return false;
    };
    const parseBackdropColor = (value) => {
        const match = String(value || "").match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?/i);
        if (!match) {
            return null;
        }
        const red = Number(match[1]);
        const green = Number(match[2]);
        const blue = Number(match[3]);
        const alpha = match[4] === undefined ? 1 : Number(match[4]);
        if (![red, green, blue, alpha].every(Number.isFinite)) {
            return null;
        }
        return { red, green, blue, alpha };
    };
    const hasRoundedCorner = (style) => {
        const corners = [
            style.borderTopLeftRadius,
            style.borderTopRightRadius,
            style.borderBottomRightRadius,
            style.borderBottomLeftRadius,
        ];
        return corners.some((value) => parseFloat(value) >= 8);
    };
    const bodyBgRaw = getStyle(document.body || document.documentElement).backgroundColor;
    const bodyBg = parseBackdropColor(bodyBgRaw);
    const backdropNamePattern =
        /\b(backdrop|background|hero[-_]?bg|bg[-_]?(layer|image|media|wrap|canvas|video)|ambient|hero[-_]?wave)\b/i;

    const backdropCandidates = activeModal ? [] : Array.from(document.body ? document.body.querySelectorAll("*") : []);
    for (const element of backdropCandidates) {
        if (element.closest("svg, canvas, script, style, noscript")) {
            continue;
        }
        if (isInsideFlaggedBackdrop(element) || !isRenderedBackdrop(element)) {
            continue;
        }
        if (element.matches("html, body")) {
            continue;
        }
        const style = getStyle(element);
        if (style.position !== "absolute" && style.position !== "fixed") {
            continue;
        }
        const numericZ = style.zIndex === "auto" ? NaN : Number(style.zIndex);
        if (getFloatingLayer(element) !== null && !(Number.isFinite(numericZ) && numericZ <= 0)) {
            continue;
        }
        if (element.querySelector("button, a[href], input, select, textarea") !== null) {
            continue;
        }
        const classText = typeof element.className === "string" ? element.className : "";
        const isDecorative =
            style.pointerEvents === "none" ||
            element.getAttribute("aria-hidden") === "true" ||
            (Number.isFinite(numericZ) && numericZ <= 0) ||
            backdropNamePattern.test(`${element.id || ""} ${classText}`);
        if (!isDecorative) {
            continue;
        }
        if (hasRoundedCorner(style) || (style.filter && style.filter.includes("blur("))) {
            continue;
        }
        const rect = getRect(element);
        if (rect.height < 160 || rect.width < Math.max(400, viewportWidth * 0.5)) {
            continue;
        }
        const elementArea = rect.width * rect.height;
        const mediaNodes = Array.from(element.querySelectorAll("img, picture, video, canvas, svg")).filter(isRenderedBackdrop);
        const hasCoveringMedia = mediaNodes.some((media) => {
            const mediaRect = getRect(media);
            return mediaRect.width * mediaRect.height >= elementArea * 0.7;
        });
        const ownBg = parseBackdropColor(style.backgroundColor);
        const hasDistinctBg =
            Boolean(ownBg && ownBg.alpha > 0.08) &&
            (!bodyBg ||
                bodyBg.alpha <= 0.08 ||
                Math.abs(ownBg.red - bodyBg.red) +
                    Math.abs(ownBg.green - bodyBg.green) +
                    Math.abs(ownBg.blue - bodyBg.blue) >
                    12);
        const paintsBackdrop = style.backgroundImage !== "none" || hasCoveringMedia || hasDistinctBg;
        if (!paintsBackdrop) {
            continue;
        }
        const offsetParent = element.offsetParent || document.documentElement;
        const parentRect =
            offsetParent === document.body || offsetParent === document.documentElement
                ? { left: 0, right: viewportWidth, width: viewportWidth }
                : getRect(offsetParent);
        if (parentRect.width < viewportWidth - 8) {
            continue;
        }

        if (rect.width >= Math.max(400, viewportWidth * 0.55) && rect.width <= viewportWidth - 32) {
            const leftGap = Math.round(rect.left - parentRect.left);
            const rightGap = Math.round(parentRect.right - rect.right);
            if (
                (leftGap >= 16 && rightGap >= 16) ||
                (Math.max(leftGap, rightGap) >= 32 && Math.min(leftGap, rightGap) >= -2)
            ) {
                flaggedBackdrops.add(element);
                findings.push({
                    kind: "backdrop-gap",
                    element: describeElement(element),
                    message: `Backdrop leaves ${leftGap}px left / ${rightGap}px right gap (${Math.round(rect.width)}px wide in ${Math.round(parentRect.width)}px viewport)`,
                });
                highlightBoxes.push({ label: "BACKDROP-GAP", ...boxOf(rect) });
                continue;
            }
        }

        if (rect.width >= viewportWidth - 8) {
            const mediaChildren = Array.from(element.querySelectorAll("img, video, canvas")).filter(isRenderedBackdrop);
            for (const media of mediaChildren) {
                const mediaRect = getRect(media);
                if (mediaRect.height < 160) {
                    continue;
                }
                const mediaStyle = getStyle(media);
                const childLeftGap = Math.round(mediaRect.left - rect.left);
                const childRightGap = Math.round(rect.right - mediaRect.right);
                let reportedMedia = false;

                if (
                    media.tagName === "IMG" &&
                    mediaStyle.objectFit === "contain" &&
                    media.complete &&
                    media.naturalWidth > 0 &&
                    media.naturalHeight > 0
                ) {
                    const naturalRatio = media.naturalWidth / media.naturalHeight;
                    const renderedRatio = mediaRect.width / mediaRect.height;
                    if (naturalRatio < renderedRatio) {
                        const drawnWidth = mediaRect.height * naturalRatio;
                        const sideGap = Math.round((mediaRect.width - drawnWidth) / 2);
                        if (sideGap >= 16) {
                            flaggedBackdrops.add(media);
                            findings.push({
                                kind: "backdrop-gap",
                                element: describeElement(media),
                                message: `Backdrop image uses object-fit: contain and leaves ${sideGap}px left / ${sideGap}px right gap (${Math.round(drawnWidth)}px drawn in ${Math.round(mediaRect.width)}px box)`,
                            });
                            highlightBoxes.push({ label: "BACKDROP-GAP", ...boxOf(mediaRect) });
                            reportedMedia = true;
                        }
                    }
                }

                if (
                    !reportedMedia &&
                    mediaRect.width >= viewportWidth * 0.5 &&
                    mediaRect.width <= viewportWidth - 32 &&
                    childLeftGap >= 16 &&
                    childRightGap >= 16
                ) {
                    flaggedBackdrops.add(media);
                    findings.push({
                        kind: "backdrop-gap",
                        element: describeElement(media),
                        message: `Backdrop media leaves ${childLeftGap}px left / ${childRightGap}px right gap (${Math.round(mediaRect.width)}px wide in ${Math.round(rect.width)}px backdrop)`,
                    });
                    highlightBoxes.push({ label: "BACKDROP-GAP", ...boxOf(mediaRect) });
                }
            }
        }
    }

    // cramped-spacing: tight padding between text and borders/surfaces, squeezed pill/button padding,
    // and headings jammed immediately beside bordered control groups.
    const parseSpacingRgb = (value) => {
        const match = String(value || "").match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?/i);
        if (!match) {
            return null;
        }
        const red = Number(match[1]);
        const green = Number(match[2]);
        const blue = Number(match[3]);
        const alpha = match[4] === undefined ? 1 : Number(match[4]);
        if (![red, green, blue, alpha].every(Number.isFinite)) {
            return null;
        }
        return { red, green, blue, alpha };
    };
    const hasVisibleBorderEdge = (style) => {
        const edges = [
            [style.borderTopWidth, style.borderTopColor],
            [style.borderRightWidth, style.borderRightColor],
            [style.borderBottomWidth, style.borderBottomColor],
            [style.borderLeftWidth, style.borderLeftColor],
        ];
        if (edges.some(([width, color]) => (parseFloat(width) || 0) >= 1 && !isClearColor(color))) {
            return true;
        }
        const shadow = style.boxShadow || "";
        return shadow !== "none" && /\binset\b/i.test(shadow) && /\b1px\b/i.test(shadow);
    };
    const nearestOpaqueAncestorBg = (element) => {
        for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
            const rgb = parseSpacingRgb(getStyle(ancestor).backgroundColor);
            if (rgb && rgb.alpha > 0.5) {
                return rgb;
            }
        }
        return { red: 255, green: 255, blue: 255, alpha: 1 };
    };
    const hasDistinctSpacingSurface = (element, style) => {
        if (hasVisibleBorderEdge(style)) {
            return true;
        }
        const ownBg = parseSpacingRgb(style.backgroundColor);
        if (!ownBg || ownBg.alpha <= 0.15) {
            return false;
        }
        const parentBg = nearestOpaqueAncestorBg(element);
        return (
            Math.abs(ownBg.red - parentBg.red) +
                Math.abs(ownBg.green - parentBg.green) +
                Math.abs(ownBg.blue - parentBg.blue) >
            12
        );
    };
    const getDirectOrLeafTextBounds = (container) => {
        const items = [];
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (!node.textContent || !node.textContent.trim()) {
                    return NodeFilter.FILTER_REJECT;
                }
                const parent = node.parentElement;
                if (!parent || !isVisible(parent)) {
                    return NodeFilter.FILTER_REJECT;
                }
                if (parent.closest("svg, canvas, script, style, noscript, img, picture, video")) {
                    return NodeFilter.FILTER_REJECT;
                }
                const parentStyle = getStyle(parent);
                if (parentStyle.position === "absolute" || parentStyle.position === "fixed") {
                    return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            },
        });
        let textNode;
        while ((textNode = walker.nextNode())) {
            const range = document.createRange();
            range.selectNodeContents(textNode);
            const rects = Array.from(range.getClientRects()).filter((rect) => rect.width > 0.5 && rect.height > 0.5);
            if (rects.length === 0) {
                continue;
            }
            const owner = textNode.parentElement;
            for (const rect of rects) {
                items.push({ rect, owner });
            }
        }
        return items;
    };
    const hasSiblingBetween = (container, textItem, side) => {
        const itemRect = textItem.rect;
        const textMidY = (itemRect.top + itemRect.bottom) / 2;
        const textMidX = (itemRect.left + itemRect.right) / 2;
        for (const element of container.querySelectorAll("button, a[href], input, select, textarea, svg, img, [role='button']")) {
            if (!isVisible(element) || element === textItem.owner || element.contains(textItem.owner) || textItem.owner.contains(element)) {
                continue;
            }
            const otherStyle = getStyle(element);
            if (otherStyle.position === "absolute" || otherStyle.position === "fixed") {
                continue;
            }
            const otherRect = getRect(element);
            if (side === "right") {
                if (otherRect.left >= itemRect.right - 2 && otherRect.top < textMidY + 8 && otherRect.bottom > textMidY - 8) {
                    return true;
                }
            } else if (side === "left") {
                if (otherRect.right <= itemRect.left + 2 && otherRect.top < textMidY + 8 && otherRect.bottom > textMidY - 8) {
                    return true;
                }
            } else if (side === "top") {
                if (otherRect.bottom <= itemRect.top + 2 && otherRect.left < textMidX + 8 && otherRect.right > textMidX - 8) {
                    return true;
                }
            } else if (side === "bottom") {
                if (otherRect.top >= itemRect.bottom - 2 && otherRect.left < textMidX + 8 && otherRect.right > textMidX - 8) {
                    return true;
                }
            }
        }
        return false;
    };

    // Check 1: cramped bordered/surface text containers (report innermost first)
    const reportedCrampedContainers = new WeakSet();
    const crampedCandidates = allElements
        .filter((element) => {
            if (!element.matches("section, article, div, aside, form, pre, blockquote, ul, ol")) {
                return false;
            }
            if (element.closest("td, th, table, header, nav, footer")) {
                return false;
            }
            if (element.matches('button, a, input, select, textarea, [role="button"], [role="tab"], [role="menu"], [role="listbox"], [role="tablist"]')) {
                return false;
            }
            const style = getStyle(element);
            if ((style.overflowY === "auto" || style.overflowY === "scroll") && element.scrollHeight > element.clientHeight + 2) {
                return false;
            }
            const rect = getRect(element);
            if (rect.width < 180 || rect.height < 24 || rect.width >= viewportWidth - 8) {
                return false;
            }
            const textLength = (element.innerText || "").trim().length;
            if (textLength < 12) {
                return false;
            }
            return hasDistinctSpacingSurface(element, style);
        })
        .reverse();

    for (const container of crampedCandidates) {
        if (Array.from(container.querySelectorAll("*")).some((child) => reportedCrampedContainers.has(child))) {
            continue;
        }
        const style = getStyle(container);
        const rect = getRect(container);
        const borderLeft = parseFloat(style.borderLeftWidth) || 0;
        const borderRight = parseFloat(style.borderRightWidth) || 0;
        const borderTop = parseFloat(style.borderTopWidth) || 0;
        const borderBottom = parseFloat(style.borderBottomWidth) || 0;
        const innerLeft = rect.left + borderLeft;
        const innerRight = rect.right - borderRight;
        const innerTop = rect.top + borderTop;
        const innerBottom = rect.bottom - borderBottom;
        const textItems = getDirectOrLeafTextBounds(container);
        if (textItems.length === 0) {
            continue;
        }

        let minLeft = Infinity;
        let minRight = Infinity;
        let minTop = Infinity;
        let minBottom = Infinity;
        for (const item of textItems) {
            const leftGap = item.rect.left - innerLeft;
            const rightGap = innerRight - item.rect.right;
            const topGap = item.rect.top - innerTop;
            const bottomGap = innerBottom - item.rect.bottom;
            if (leftGap >= -1 && !hasSiblingBetween(container, item, "left")) {
                minLeft = Math.min(minLeft, leftGap);
            }
            if (rightGap >= -1 && !hasSiblingBetween(container, item, "right")) {
                minRight = Math.min(minRight, rightGap);
            }
            if (topGap >= -1 && !hasSiblingBetween(container, item, "top")) {
                minTop = Math.min(minTop, topGap);
            }
            if (bottomGap >= -1 && !hasSiblingBetween(container, item, "bottom")) {
                minBottom = Math.min(minBottom, bottomGap);
            }
        }

        const hasBorder = hasVisibleBorderEdge(style);
        const radius = parseFloat(style.borderTopLeftRadius) || 0;
        const minVert = Math.min(minTop, minBottom);
        const minHoriz = Math.min(minLeft, minRight);
        const textLength = (container.innerText || "").trim().length;

        if (rect.height >= 24 && (hasBorder || radius >= 6) && (minVert < 5 || minHoriz < 6)) {
            reportedCrampedContainers.add(container);
            findings.push({
                kind: "cramped-spacing",
                element: describeElement(container),
                message: `Text sits too close to container edge (top/bottom min ${Math.round(minVert)}px, left/right min ${Math.round(minHoriz)}px)`,
            });
            highlightBoxes.push({ label: "CRAMPED", ...boxOf(rect) });
        } else if (
            rect.width >= 260 &&
            rect.height >= 120 &&
            textLength >= 40 &&
            hasBorder &&
            (minLeft < 12 || minTop < 10)
        ) {
            reportedCrampedContainers.add(container);
            warnings.push({
                kind: "cramped-spacing",
                element: describeElement(container),
                message: `Card/code container padding feels tight (left ${Math.round(minLeft)}px, top ${Math.round(minTop)}px)`,
            });
        }
    }

    // Check 2: cramped bordered or pill interactive controls
    for (const control of interactive) {
        if (!isVisible(control)) {
            continue;
        }
        const style = getStyle(control);
        if (style.display === "inline") {
            continue;
        }
        if (!hasDistinctSpacingSurface(control, style)) {
            continue;
        }
        const text = (control.innerText || control.textContent || "").trim();
        if (text.length < 2) {
            continue;
        }
        const rect = getRect(control);
        if (rect.height < 18 || rect.height > 64 || rect.width < 24) {
            continue;
        }
        if (
            control.tagName === "BUTTON" &&
            style.appearance === "auto" &&
            (parseFloat(style.borderTopLeftRadius) || 0) === 0 &&
            style.borderTopStyle === "outset"
        ) {
            continue;
        }
        const borderLeft = parseFloat(style.borderLeftWidth) || 0;
        const borderRight = parseFloat(style.borderRightWidth) || 0;
        const borderTop = parseFloat(style.borderTopWidth) || 0;
        const borderBottom = parseFloat(style.borderBottomWidth) || 0;
        const textItems = getDirectOrLeafTextBounds(control);
        const mediaItems = Array.from(control.querySelectorAll("svg, img"))
            .filter(isVisible)
            .map((node) => getRect(node))
            .filter((box) => box.width > 1 && box.height > 1);
        const contentRects = [...textItems.map((item) => item.rect), ...mediaItems];
        if (contentRects.length === 0) {
            continue;
        }
        const contentLeft = Math.min(...contentRects.map((box) => box.left));
        const contentRight = Math.max(...contentRects.map((box) => box.right));
        const contentTop = Math.min(...contentRects.map((box) => box.top));
        const contentBottom = Math.max(...contentRects.map((box) => box.bottom));
        const leftGap = contentLeft - (rect.left + borderLeft);
        const rightGap = rect.right - borderRight - contentRight;
        const topGap = contentTop - (rect.top + borderTop);
        const bottomGap = rect.bottom - borderBottom - contentBottom;
        const minHoriz = Math.min(leftGap, rightGap);
        const minVert = Math.min(topGap, bottomGap);
        const isPill = (parseFloat(style.borderTopLeftRadius) || 0) >= rect.height / 2 - 1;
        const minHorizThreshold = isPill ? 7 : 5;
        if (minHoriz < minHorizThreshold || minVert < 3) {
            const detail = `Control padding too tight around "${text.slice(0, 24)}" (horiz min ${Math.round(minHoriz)}px, vert min ${Math.round(minVert)}px)`;
            if (minHoriz < 4 || minVert < 2) {
                findings.push({
                    kind: "cramped-spacing",
                    element: describeElement(control),
                    message: detail,
                });
                highlightBoxes.push({ label: "CRAMPED", ...boxOf(rect) });
            } else {
                warnings.push({
                    kind: "cramped-spacing",
                    element: describeElement(control),
                    message: detail,
                });
            }
        }
    }

    // Check 3: headings/text squeezed immediately beside bordered controls in a horizontal flex/grid row
    const isBorderedControlOrGroup = (element) => {
        if (element.matches('button, a[href], [role="button"], [role="tab"]') && hasVisibleBorderEdge(getStyle(element))) {
            return true;
        }
        return Array.from(element.querySelectorAll('button, a[href], [role="button"], [role="tab"]')).some(
            (child) => isVisible(child) && hasVisibleBorderEdge(getStyle(child))
        );
    };
    for (const row of allElements) {
        const rowStyle = getStyle(row);
        const isRowLayout =
            (rowStyle.display.includes("flex") && rowStyle.flexDirection.startsWith("row")) ||
            rowStyle.display.includes("grid");
        if (!isRowLayout) {
            continue;
        }
        const children = Array.from(row.children).filter(isVisible);
        if (children.length < 2) {
            continue;
        }
        for (let index = 0; index < children.length - 1; index += 1) {
            const first = children[index];
            const second = children[index + 1];
            const firstRect = getRect(first);
            const secondRect = getRect(second);
            const verticalOverlap = Math.min(firstRect.bottom, secondRect.bottom) - Math.max(firstRect.top, secondRect.top);
            const minHeight = Math.min(firstRect.height, secondRect.height);
            if (minHeight <= 0 || verticalOverlap / minHeight < 0.5) {
                continue;
            }
            const gap = Math.round(secondRect.left - firstRect.right);
            if (gap < 0 || gap >= 6) {
                continue;
            }
            const firstIsText = first.matches("h1, h2, h3, h4, h5, h6, p, span, strong");
            const secondIsText = second.matches("h1, h2, h3, h4, h5, h6, p, span, strong");
            const firstIsBordered = isBorderedControlOrGroup(first);
            const secondIsBordered = isBorderedControlOrGroup(second);
            if ((firstIsText && secondIsBordered) || (secondIsText && firstIsBordered)) {
                warnings.push({
                    kind: "cramped-spacing",
                    element: describeElement(row),
                    message: `Text squeezed ${gap}px beside bordered control inside ${describeElement(row)}`,
                });
                break;
            }
        }
    }

    // prose-block-cramped: table, pre, or blockquote jammed < 6px against adjacent paragraph/heading/list copy
    let proseWarnings = 0;
    const proseBlocks = allElements.filter(
        (element) =>
            element.matches("table, pre, blockquote") &&
            element.closest('main, article, section, [class*="prose"], [class*="markdown"], [class*="message"]')
    );
    const findVisibleSibling = (start, direction) => {
        let node = direction === "prev" ? start.previousElementSibling : start.nextElementSibling;
        while (node) {
            if (isVisible(node)) {
                return node;
            }
            node = direction === "prev" ? node.previousElementSibling : node.nextElementSibling;
        }
        return null;
    };
    const adjacentTextSelector = "p, h1, h2, h3, h4, ul, ol";
    for (const block of proseBlocks) {
        if (proseWarnings >= 3) {
            break;
        }
        const blockRect = getRect(block);
        if (blockRect.width < 160 || blockRect.height < 36) {
            continue;
        }
        const previousSibling = findVisibleSibling(block, "prev");
        const nextSibling = findVisibleSibling(block, "next");
        let tightGap = null;
        let side = "";
        if (previousSibling && previousSibling.matches(adjacentTextSelector)) {
            const gapTop = blockRect.top - getRect(previousSibling).bottom;
            if (gapTop >= 0 && gapTop < 6) {
                tightGap = Math.round(gapTop);
                side = "above";
            }
        }
        if (tightGap === null && nextSibling && nextSibling.matches(adjacentTextSelector)) {
            const gapBottom = getRect(nextSibling).top - blockRect.bottom;
            if (gapBottom >= 0 && gapBottom < 6) {
                tightGap = Math.round(gapBottom);
                side = "below";
            }
        }
        if (tightGap !== null) {
            proseWarnings += 1;
            warnings.push({
                kind: "prose-block-cramped",
                element: describeElement(block),
                message: `Block ${describeElement(block)} has only ${tightGap}px vertical spacing to text ${side}`,
            });
        }
    }
}
