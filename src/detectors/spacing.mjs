export function runSpacingDetectors(ctx) {
    const {
        getStyle,
        getRect,
        isVisible,
        isClearColor,
        describeElement,
        buildCssSelector,
        isRuleIgnoredOnElement,
        getTightTextRect,
        boxOf,
        viewportWidth,
        getFloatingLayer,
        allElements,
        groups,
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

    for (const element of ctx.backdrops) {
        const style = getStyle(element);
        if (isInsideFlaggedBackdrop(element) || !isRenderedBackdrop(element)) {
            continue;
        }
        if (element.matches("html, body")) {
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
        if (parseFloat(style.borderTopWidth) >= 1 && !isClearColor(style.borderTopColor) ||
            parseFloat(style.borderRightWidth) >= 1 && !isClearColor(style.borderRightColor) ||
            parseFloat(style.borderBottomWidth) >= 1 && !isClearColor(style.borderBottomColor) ||
            parseFloat(style.borderLeftWidth) >= 1 && !isClearColor(style.borderLeftColor)) return true;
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
                if (parseFloat(parentStyle.textIndent) < -999 && parentStyle.backgroundImage !== "none") {
                    return NodeFilter.FILTER_REJECT;
                }
                if (parentStyle.position === "absolute" || parentStyle.position === "fixed") {
                    return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            },
        });
        let textNode;
        while ((textNode = walker.nextNode())) {
            const rects = Array.from(ctx.textRects(textNode)).filter((rect) => rect.width > 0.5 && rect.height > 0.5);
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
    const hasSiblingBetween = (siblings, textItem, side) => {
        const itemRect = textItem.rect;
        const textMidY = (itemRect.top + itemRect.bottom) / 2;
        const textMidX = (itemRect.left + itemRect.right) / 2;
        const horizontal = side === "left" || side === "right";
        for (const {element,otherRect} of siblings) {
            if (element === textItem.owner) continue;
            if (horizontal) {
                if (otherRect.top >= textMidY + 8 || otherRect.bottom <= textMidY - 8) continue;
                if (side === "right" ? otherRect.left < itemRect.right - 2 : otherRect.right > itemRect.left + 2) continue;
            } else {
                if (otherRect.left >= textMidX + 8 || otherRect.right <= textMidX - 8) continue;
                if (side === "top" ? otherRect.bottom > itemRect.top + 2 : otherRect.top < itemRect.bottom - 2) continue;
            }
            if (!element.contains(textItem.owner) && !textItem.owner.contains(element)) return true;
        }
        return false;
    };

    // Check 1: cramped bordered/surface text containers (report innermost first)
    const reportedCrampedContainers = new WeakSet();
    function markCramped(container) {
        for (let node=container;node;node=node.parentElement) reportedCrampedContainers.add(node);
    }
    const crampedCandidates = ctx.select("section, article, div, aside, form, pre, blockquote, ul, ol")
        .filter((element) => {
            const rect = getRect(element);
            if (rect.width < 180 || rect.height < 24 || rect.width >= viewportWidth - 8) return false;
            if (element.closest("td, th, table, header, nav, footer")) {
                return false;
            }
            if (element.matches('button, a, input, select, textarea, [role="button"], [role="tab"], [role="menu"], [role="listbox"], [role="tablist"]')) {
                return false;
            }
            const style = getStyle(element);
            if (/auto|scroll/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 2 && element.querySelector(":scope > table")) return false;
            if ((style.overflowY === "auto" || style.overflowY === "scroll") && element.scrollHeight > element.clientHeight + 2) {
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
        if (reportedCrampedContainers.has(container)) {
            continue;
        }
        const style = getStyle(container);
        const rect = getRect(container);
        const hasBorder = hasVisibleBorderEdge(style);
        const radius = parseFloat(style.borderTopLeftRadius) || 0;
        if (!hasBorder && radius < 6) continue;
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

        // Blocking controls can only increase the minimum clearance. Skip
        // their walk when even the unfiltered text clears every threshold.
        const large = hasBorder && rect.width >= 260 && rect.height >= 120;
        if (!textItems.some(({rect:r}) =>
            (r.left >= innerLeft-1 && r.left < innerLeft+(large ? 12 : 6)) ||
            (r.right <= innerRight+1 && r.right > innerRight-6) ||
            (r.top >= innerTop-1 && r.top < innerTop+(large ? 10 : 5)) ||
            (r.bottom <= innerBottom+1 && r.bottom > innerBottom-5))) continue;
        const siblings = [];
        for (const element of container.querySelectorAll("button, a[href], input, select, textarea, svg, img, [role='button']")) {
            if (!isVisible(element)) continue;
            const position = getStyle(element).position;
            if (position === "absolute" || position === "fixed") continue;
            siblings.push({element,otherRect:getRect(element)});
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
            if (leftGap >= -1 && leftGap < minLeft && !hasSiblingBetween(siblings, item, "left")) {
                minLeft = Math.min(minLeft, leftGap);
            }
            if (rightGap >= -1 && rightGap < minRight && !hasSiblingBetween(siblings, item, "right")) {
                minRight = Math.min(minRight, rightGap);
            }
            if (topGap >= -1 && topGap < minTop && !hasSiblingBetween(siblings, item, "top")) {
                minTop = Math.min(minTop, topGap);
            }
            if (bottomGap >= -1 && bottomGap < minBottom && !hasSiblingBetween(siblings, item, "bottom")) {
                minBottom = Math.min(minBottom, bottomGap);
            }
        }

        const borderTopVisible = borderTop >= 1 && !isClearColor(style.borderTopColor);
        const borderRightVisible = borderRight >= 1 && !isClearColor(style.borderRightColor);
        const borderBottomVisible = borderBottom >= 1 && !isClearColor(style.borderBottomColor);
        const borderLeftVisible = borderLeft >= 1 && !isClearColor(style.borderLeftColor);
        const hasInsetShadow =
            style.boxShadow !== "none" && /\binset\b/i.test(style.boxShadow) && /\b1px\b/i.test(style.boxShadow);
        const ownBgRgb = parseSpacingRgb(style.backgroundColor);
        const parentBgRgb = nearestOpaqueAncestorBg(container);
        const hasBgSurface =
            Boolean(ownBgRgb && ownBgRgb.alpha > 0.15) &&
            Math.abs(ownBgRgb.red - parentBgRgb.red) +
                Math.abs(ownBgRgb.green - parentBgRgb.green) +
                Math.abs(ownBgRgb.blue - parentBgRgb.blue) >
                12;
        const topBounded = hasBgSurface || hasInsetShadow || borderTopVisible;
        const bottomBounded = hasBgSurface || hasInsetShadow || borderBottomVisible;
        const leftBounded = hasBgSurface || hasInsetShadow || borderLeftVisible;
        const rightBounded = hasBgSurface || hasInsetShadow || borderRightVisible;
        const boundedTop = topBounded ? minTop : Infinity;
        const boundedBottom = bottomBounded ? minBottom : Infinity;
        const boundedLeft = leftBounded ? minLeft : Infinity;
        const boundedRight = rightBounded ? minRight : Infinity;
        const minVert = Math.min(boundedTop, boundedBottom);
        const minHoriz = Math.min(boundedLeft, boundedRight);

        if (rect.height >= 24 && (hasBorder || radius >= 6) && (minVert < 5 || minHoriz < 6)) {
            markCramped(container);
            const parts = [];
            if (Number.isFinite(minVert)) {
                parts.push(`top/bottom min ${Math.round(minVert)}px`);
            }
            if (Number.isFinite(minHoriz)) {
                parts.push(`left/right min ${Math.round(minHoriz)}px`);
            }
            findings.push({
                kind: "cramped-spacing",
                element: describeElement(container),
                message: `Text sits too close to container edge (${parts.join(", ")})`,
            });
            highlightBoxes.push({ label: "CRAMPED", ...boxOf(rect) });
        } else if (
            large && (boundedLeft < 12 || boundedTop < 10) &&
            (container.innerText || "").trim().length >= 40
        ) {
            markCramped(container);
            const tightParts = [];
            if (Number.isFinite(boundedLeft)) {
                tightParts.push(`left ${Math.round(boundedLeft)}px`);
            }
            if (Number.isFinite(boundedTop)) {
                tightParts.push(`top ${Math.round(boundedTop)}px`);
            }
            warnings.push({
                kind: "cramped-spacing",
                element: describeElement(container),
                message: `Card/code container padding feels tight (${tightParts.join(", ")})`,
            });
        }
    }

    // Check 2: cramped bordered or pill interactive controls
    for (const control of interactive) {
        if (!isVisible(control)) {
            continue;
        }
        const rect = getRect(control);
        if (rect.height < 18 || rect.height > 64 || rect.width < 24) continue;
        const style = getStyle(control);
        if (style.display === "inline") {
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
        if (!hasDistinctSpacingSurface(control, style)) {
            continue;
        }
        const text = (control.innerText || control.textContent || "").trim();
        if (text.length < 2) {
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
    for (const row of groups) {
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

    // gestalt-proximity-violation: Law of Proximity inversions for form labels (Mode A) and flat-sibling headings (Mode B)
    let gestaltWarnings = 0;
    const hasHorizontalOverlap = (firstRect, secondRect, minRatio) => {
        const overlap = Math.min(firstRect.right, secondRect.right) - Math.max(firstRect.left, secondRect.left);
        const minWidth = Math.min(firstRect.width, secondRect.width);
        return minWidth > 0 && overlap / minWidth >= minRatio;
    };
    const hasVisibleRegionBoundary = (element) => {
        if (!element || element.nodeType !== 1) {
            return false;
        }
        const style = getStyle(element);
        const hasBorderTop = parseFloat(style.borderTopWidth) > 0 && !isClearColor(style.borderTopColor);
        const hasBorderBottom = parseFloat(style.borderBottomWidth) > 0 && !isClearColor(style.borderBottomColor);
        const hasFullBorder =
            hasBorderTop &&
            hasBorderBottom &&
            parseFloat(style.borderLeftWidth) > 0 &&
            parseFloat(style.borderRightWidth) > 0;
        if (hasFullBorder) {
            return true;
        }
        if (style.boxShadow && style.boxShadow !== "none") {
            return true;
        }
        const parentBg = element.parentElement ? getStyle(element.parentElement).backgroundColor : "";
        if (!isClearColor(style.backgroundColor) && style.backgroundColor !== parentBg) {
            return true;
        }
        return false;
    };
    const getLabelTextBounds = (label, control) => {
        if (!label.contains(control)) {
            return getRect(label);
        }
        const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
        let minTop = Infinity;
        let maxBottom = -Infinity;
        let minLeft = Infinity;
        let maxRight = -Infinity;
        let node = walker.nextNode();
        while (node) {
            if ((node.nodeValue || "").trim().length > 0 && !control.contains(node)) {
                const parent = node.parentElement;
                if (parent && isVisible(parent)) {
                    const range = document.createRange();
                    range.selectNodeContents(node);
                    const rect = range.getBoundingClientRect();
                    if (rect.width > 1 && rect.height > 1) {
                        minTop = Math.min(minTop, rect.top);
                        maxBottom = Math.max(maxBottom, rect.bottom);
                        minLeft = Math.min(minLeft, rect.left);
                        maxRight = Math.max(maxRight, rect.right);
                    }
                }
            }
            node = walker.nextNode();
        }
        if (minTop < Infinity && maxBottom > minTop) {
            return {
                top: minTop,
                bottom: maxBottom,
                left: minLeft,
                right: maxRight,
                width: maxRight - minLeft,
                height: maxBottom - minTop,
            };
        }
        return getTightTextRect(label);
    };
    const hasDividerBetween = (upperElement, lowerElement, scope) => {
        if (!scope) {
            return false;
        }
        const upperRect = getRect(upperElement);
        const lowerRect = getRect(lowerElement);
        const isFormControl = (element) => element.matches("input, select, textarea, button");
        const upperBorderBottom =
            !isFormControl(upperElement) &&
            parseFloat(getStyle(upperElement).borderBottomWidth) > 0 &&
            !isClearColor(getStyle(upperElement).borderBottomColor);
        const lowerBorderTop =
            !isFormControl(lowerElement) &&
            parseFloat(getStyle(lowerElement).borderTopWidth) > 0 &&
            !isClearColor(getStyle(lowerElement).borderTopColor);
        if (upperBorderBottom || lowerBorderTop) {
            return true;
        }
        const rules = scope.querySelectorAll('hr, [role="separator"]');
        for (const rule of rules) {
            if (!isVisible(rule)) {
                continue;
            }
            const rect = getRect(rule);
            const midY = rect.top + rect.height / 2;
            if (midY >= upperRect.bottom - 2 && midY <= lowerRect.top + 2) {
                return true;
            }
        }
        let upperCard = upperElement.parentElement;
        while (upperCard && upperCard !== scope) {
            if (hasVisibleRegionBoundary(upperCard) && !upperCard.contains(lowerElement)) {
                return true;
            }
            upperCard = upperCard.parentElement;
        }
        let lowerCard = lowerElement.parentElement;
        while (lowerCard && lowerCard !== scope) {
            if (hasVisibleRegionBoundary(lowerCard) && !lowerCard.contains(upperElement)) {
                return true;
            }
            lowerCard = lowerCard.parentElement;
        }
        return false;
    };

    const excludedLabelControls = new Set(["hidden", "checkbox", "radio", "submit", "button", "reset"]);
    for (const label of ctx.select("label")) {
        if (gestaltWarnings >= 3) {
            break;
        }
        if (label.tagName !== "LABEL" || !isVisible(label)) {
            continue;
        }
        if (isRuleIgnoredOnElement(label, "gestalt-proximity-violation")) {
            continue;
        }
        const control = label.control;
        if (!control || !isVisible(control)) {
            continue;
        }
        if (control.tagName === "INPUT" && excludedLabelControls.has(String(control.type || "").toLowerCase())) {
            continue;
        }
        const labelBounds = getLabelTextBounds(label, control);
        const controlRect = getRect(control);
        if (labelBounds.bottom > controlRect.top + 2) {
            continue;
        }
        if (!hasHorizontalOverlap(labelBounds, controlRect, 0.5)) {
            continue;
        }
        const scope = label.closest("form, fieldset") || label.parentElement?.parentElement || document.body;
        const candidateHelpers = scope.querySelectorAll("p, small, span, div");
        let hasHelperBetween = false;
        for (const helper of candidateHelpers) {
            if (helper === label || helper === control || helper.contains(label) || helper.contains(control) || label.contains(helper) || !isVisible(helper)) {
                continue;
            }
            if ((helper.innerText || "").trim().length === 0) {
                continue;
            }
            const helperRect = getRect(helper);
            const helperMidY = helperRect.top + helperRect.height / 2;
            if (helperMidY > labelBounds.bottom && helperMidY < controlRect.top && hasHorizontalOverlap(helperRect, controlRect, 0.35)) {
                hasHelperBetween = true;
                break;
            }
        }
        if (hasHelperBetween) {
            continue;
        }
        const gapWithin = controlRect.top - labelBounds.bottom;
        if (gapWithin < 6) {
            continue;
        }
        let nearestPrev = null;
        let nearestPrevBottom = -Infinity;
        const prevCandidates = scope.querySelectorAll("input, select, textarea, p, small, label, button");
        for (const candidate of prevCandidates) {
            if (
                candidate === label ||
                candidate === control ||
                label.contains(candidate) ||
                candidate.contains(label) ||
                !isVisible(candidate)
            ) {
                continue;
            }
            if (candidate.tagName === "INPUT" && String(candidate.type || "").toLowerCase() === "hidden") {
                continue;
            }
            const rect = getRect(candidate);
            if (rect.bottom <= labelBounds.top + 2 && labelBounds.top - rect.bottom <= 160 && hasHorizontalOverlap(rect, labelBounds, 0.35)) {
                if (rect.bottom > nearestPrevBottom) {
                    nearestPrevBottom = rect.bottom;
                    nearestPrev = candidate;
                }
            }
        }
        if (!nearestPrev) {
            continue;
        }
        if (hasDividerBetween(nearestPrev, label, scope)) {
            continue;
        }
        const gapBetween = labelBounds.top - nearestPrevBottom;
        if (gapBetween >= 0 && gapBetween <= gapWithin) {
            gestaltWarnings += 1;
            warnings.push({
                kind: "gestalt-proximity-violation",
                element: describeElement(label),
                selector: buildCssSelector(label),
                box: boxOf(labelBounds),
                message: `Label ${describeElement(label)} sits ${Math.round(gapWithin)}px from its control but only ${Math.round(gapBetween)}px from the previous field`,
            });
        }
    }

    for (const heading of ctx.select("h2, h3, h4")) {
        if (gestaltWarnings >= 3) {
            break;
        }
        if (!heading.matches("h2, h3, h4") || !isVisible(heading)) {
            continue;
        }
        if (!heading.closest("main, article, section") || heading.closest("header, nav, aside, footer, table")) {
            continue;
        }
        if (isRuleIgnoredOnElement(heading, "gestalt-proximity-violation")) {
            continue;
        }
        const parent = heading.parentElement;
        if (parent) {
            const parentRect = getRect(parent);
            if (hasVisibleRegionBoundary(parent) && parentRect.height < 160) {
                continue;
            }
        }
        const previousSibling = heading.previousElementSibling;
        const nextSibling = heading.nextElementSibling;
        if (!previousSibling || !nextSibling || !isVisible(previousSibling) || !isVisible(nextSibling)) {
            continue;
        }
        if (!nextSibling.matches("p, ul, ol, div, pre, table, dl, blockquote, figure")) {
            continue;
        }
        if (!previousSibling.matches("p, ul, ol, pre, table, blockquote, figure, div, section")) {
            continue;
        }
        const prevRect = getRect(previousSibling);
        const prevTextLength = (previousSibling.innerText || "").trim().length;
        if (prevRect.height < 36 && prevTextLength < 60) {
            continue;
        }
        const headingRect = getRect(heading);
        const nextRect = getRect(nextSibling);
        if (prevRect.bottom > headingRect.top + 2 || headingRect.bottom > nextRect.top + 2) {
            continue;
        }
        if (!hasHorizontalOverlap(prevRect, headingRect, 0.4) || !hasHorizontalOverlap(headingRect, nextRect, 0.4)) {
            continue;
        }
        if (hasVisibleRegionBoundary(previousSibling) || hasVisibleRegionBoundary(nextSibling)) {
            continue;
        }
        const gapAbove = headingRect.top - prevRect.bottom;
        const gapBelow = nextRect.top - headingRect.bottom;
        if (gapBelow >= 6 && gapAbove >= 0 && gapAbove <= gapBelow - 4) {
            gestaltWarnings += 1;
            warnings.push({
                kind: "gestalt-proximity-violation",
                element: describeElement(heading),
                selector: buildCssSelector(heading),
                box: boxOf(headingRect),
                message: `Heading ${describeElement(heading)} sits closer to the preceding block (${Math.round(gapAbove)}px) than its own content (${Math.round(gapBelow)}px)`,
            });
        }
    }
}
