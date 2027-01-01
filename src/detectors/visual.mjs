export function runVisualDetectors(ctx) {
    const {
        evalOptions,
        getStyle,
        getRect,
        isVisible,
        readNormalizedLabel,
        describeElement,
        buildCssSelector,
        isRuleIgnoredOnElement,
        boxOf,
        isClearColor,
        parseRgba,
        contrastRatio,
        viewportWidth,
        viewportHeight,
        isFullscreenBackdrop,
        getFloatingLayer,
        getTightTextRect,
        countTextLines,
        compositeEffectiveBackground,
        allElements,
        groups,
        interactive,
        interactiveBoxes,
        findings,
        warnings,
        highlightBoxes,
        metricsState,
    } = ctx;

    const computeApcaLc = (fgRgb, bgRgb) => {
        const srgbToY = (rgb) => {
            const rLinear = Math.pow(Math.max(0, Math.min(255, rgb[0])) / 255, 2.4);
            const gLinear = Math.pow(Math.max(0, Math.min(255, rgb[1])) / 255, 2.4);
            const bLinear = Math.pow(Math.max(0, Math.min(255, rgb[2])) / 255, 2.4);
            let yVal = 0.2126729 * rLinear + 0.7151522 * gLinear + 0.0721750 * bLinear;
            if (yVal < 0.022) {
                yVal += Math.pow(0.022 - yVal, 1.414);
            }
            return yVal;
        };
        const txtY = srgbToY(fgRgb);
        const bgY = srgbToY(bgRgb);
        if (Math.abs(bgY - txtY) < 0.0005) {
            return { lc: 0, bgY, txtY };
        }
        if (bgY > txtY) {
            const sapc = (Math.pow(bgY, 0.56) - Math.pow(txtY, 0.57)) * 1.14;
            return { lc: sapc < 0.1 ? 0 : (sapc - 0.027) * 100, bgY, txtY };
        }
        const sapc = (Math.pow(bgY, 0.65) - Math.pow(txtY, 0.62)) * 1.14;
        return { lc: sapc > -0.1 ? 0 : (sapc + 0.027) * 100, bgY, txtY };
    };

    // A media-free page needs no per-label hit-stack walk. When media is
    // present, ask the browser only at points within its painted bounds.
    const media = [...ctx.lookup("img,video,canvas")].map(node=>ctx.getRect(node));
    // Range rectangles survive clipping. A rolled-out label may still have
    // a nonempty range in the viewport while none of its ink can be seen.
    const clippedText = (element, text) => {
        let positioned = false;
        for (let node=element; node; node=node.parentElement) {
            const style = getStyle(node);
            if (style.display === "contents" || style.display === "inline") continue;
            const clip = style.clipPath;
            if (clip?.startsWith("inset(")) {
                const sides = clip.slice(6,-1).split(" round ")[0].split(/\s+/);
                const [top,right=top,bottom=top,left=right] = sides;
                const percent = value=>value.endsWith("%") ? parseFloat(value) : NaN;
                if (percent(top)+percent(bottom)>=100 || percent(left)+percent(right)>=100) return true;
            }
            // Absolute descendants can escape an intervening overflow box.
            if (positioned && style.position !== "static") positioned = false;
            if (!positioned && node!==document.body && node!==document.documentElement &&
                (style.overflowX==="hidden" || style.overflowY==="hidden")) {
                const box = getRect(node);
                if (style.overflowX==="hidden" && (text.right<=box.left || text.left>=box.right)) return true;
                if (style.overflowY==="hidden" && (text.bottom<=box.top || text.top>=box.bottom)) return true;
            }
            if (style.position==="fixed") break;
            if (style.position==="absolute") positioned = true;
        }
        return false;
    };
    // contrast-check: WCAG 2.0 text contrast against composited background color
    // plus apca-contrast (0.0.98G-4g) strictly on WCAG 2.0 blind spots (dark-mode reverse polarity & thin fonts)
    for (const element of allElements) {
        const directText = ctx.directText(element);
        if (directText.length < 3) continue;
        if (element.matches("input, textarea, select, option, script, style, svg")) {
            continue;
        }
        if (element.disabled || element.closest('[disabled], [aria-disabled="true"]')) {
            continue;
        }
        const tightRect = getTightTextRect(element);
        if (!tightRect || tightRect.bottom < 0 || tightRect.top > viewportHeight || tightRect.right < 0 || tightRect.left > viewportWidth) {
            continue;
        }
        if (typeof element.getAnimations === "function" && element.getAnimations().some((animation) => animation.playState === "running")) {
            continue;
        }
        const style = getStyle(element);
        const foregroundRgba = parseRgba(style.color);
        if (!foregroundRgba || foregroundRgba[3] < 0.2) {
            continue;
        }
        const backgroundRgb = compositeEffectiveBackground(element);
        if (!backgroundRgb) {
            continue;
        }
        const centerX = Math.max(0, Math.min(viewportWidth - 1, (tightRect.left + tightRect.right) / 2));
        const centerY = Math.max(0, Math.min(viewportHeight - 1, (tightRect.top + tightRect.bottom) / 2));
        if (media.some(box=>centerX >= box.left-1 && centerX <= box.right+1 &&
            centerY >= box.top-1 && centerY <= box.bottom+1) &&
            document.elementsFromPoint(centerX, centerY).some(node=>node.matches("img,video,canvas"))) {
            continue;
        }
        const fgAlpha = foregroundRgba[3];
        const blendedFg = [
            foregroundRgba[0] * fgAlpha + backgroundRgb[0] * (1 - fgAlpha),
            foregroundRgba[1] * fgAlpha + backgroundRgb[1] * (1 - fgAlpha),
            foregroundRgba[2] * fgAlpha + backgroundRgb[2] * (1 - fgAlpha),
        ];
        const ratio = contrastRatio(blendedFg, backgroundRgb);
        const fontSize = parseFloat(style.fontSize) || 16;
        const fontWeight = parseInt(style.fontWeight, 10) || 400;
        const isLargeText = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        const minWarning = isLargeText ? 3.0 : 4.5;
        const minCritical = isLargeText ? 2.0 : 2.5;
        if (ratio < minWarning && clippedText(element,tightRect)) continue;
        if (ratio < minCritical) {
            findings.push({
                kind: "contrast-check",
                element: describeElement(element),
                message: `Low contrast ${ratio.toFixed(2)}:1 (minimum ${minWarning}:1 for ${Math.round(fontSize)}px text)`,
            });
            highlightBoxes.push({ label: "CONTRAST", ...boxOf(tightRect) });
        } else if (ratio < minWarning) {
            warnings.push({
                kind: "contrast-check",
                element: describeElement(element),
                message: `Contrast ${ratio.toFixed(2)}:1 below WCAG AA ${minWarning}:1 (${Math.round(fontSize)}px text)`,
            });
        } else {
            const { lc, bgY, txtY } = computeApcaLc(blendedFg, backgroundRgb);
            const absLc = Math.abs(lc);
            const isReversePolarityDark = bgY < txtY && fontSize < 18 && absLc < 45;
            const isThinFontGap = fontWeight <= 300 && fontSize <= 18 && absLc < 60;
            if ((isReversePolarityDark || isThinFontGap) && !clippedText(element,tightRect)) {
                warnings.push({
                    kind: "apca-contrast",
                    element: describeElement(element),
                    message: `APCA perceptual contrast Lc ${lc.toFixed(0)} is low for ${Math.round(fontSize)}px w${fontWeight} text`,
                });
            }
        }
    }

    // chrome-budget: merged vertical share of fixed/sticky horizontal bars
    const chromeIntervals = [];
    for (const element of ctx.anchored) {
        if (element.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], [role="listbox"], [popover]:popover-open')) {
            continue;
        }
        const style = getStyle(element);
        if (style.position !== "fixed" && style.position !== "sticky") {
            continue;
        }
        if (isFullscreenBackdrop(element) || getFloatingLayer(element) !== null) {
            continue;
        }
        const rect = getRect(element);
        if (rect.width < viewportWidth * 0.85 || rect.height < 24 || rect.height >= viewportHeight * 0.6) {
            continue;
        }
        const pinnedTop = rect.top <= 180;
        const pinnedBottom = rect.bottom >= viewportHeight - 180;
        if (!pinnedTop && !pinnedBottom) {
            continue;
        }
        const clampedTop = Math.max(0, rect.top);
        const clampedBottom = Math.min(viewportHeight, rect.bottom);
        if (clampedBottom > clampedTop + 4) {
            chromeIntervals.push([clampedTop, clampedBottom]);
        }
    }
    chromeIntervals.sort((first, second) => first[0] - second[0]);
    const mergedIntervals = [];
    for (const interval of chromeIntervals) {
        const last = mergedIntervals[mergedIntervals.length - 1];
        if (last && interval[0] <= last[1] + 2) {
            last[1] = Math.max(last[1], interval[1]);
        } else {
            mergedIntervals.push([interval[0], interval[1]]);
        }
    }
    const coveredHeight = mergedIntervals.reduce((sum, interval) => sum + (interval[1] - interval[0]), 0);
    const chromeRatio = coveredHeight / viewportHeight;
    metricsState.coveredHeight = coveredHeight;
    metricsState.chromeRatio = chromeRatio;
    const isMobileViewport = viewportWidth <= 500;
    const chromeFindingThreshold = isMobileViewport ? 0.25 : 0.3;
    const chromeWarningThreshold = isMobileViewport ? 0.2 : 0.23;
    const chromePercent = Math.round(chromeRatio * 100);
    if (chromeRatio >= chromeFindingThreshold) {
        findings.push({
            kind: "chrome-budget",
            element: "fixed/sticky chrome",
            message: `Persistent bars cover ${chromePercent}% of viewport height (${Math.round(coveredHeight)}px / ${viewportHeight}px)`,
        });
    } else if (chromeRatio >= chromeWarningThreshold && mergedIntervals.length >= 2) {
        warnings.push({
            kind: "chrome-budget",
            element: "fixed/sticky chrome",
            message: `${mergedIntervals.length} persistent bars cover ${chromePercent}% of viewport height (${Math.round(coveredHeight)}px / ${viewportHeight}px)`,
        });
    }

    // badge-pill-sprawl: >= 5 compact non-interactive pill/chip elements inside one container
    const pillsByParent = new Map();
    for (const element of ctx.select("span, small, div")) {
        const rect = getRect(element);
        if (rect.height < 14 || rect.height > 32 || rect.width < 16 || rect.width > 160) {
            continue;
        }
        const style = getStyle(element);
        const radius = parseFloat(style.borderTopLeftRadius) || 0;
        if (radius < 8) continue;
        if (element.childElementCount && element.querySelector("button, a, input, select, textarea, [role='button']")) continue;
        const hasDistinctSurface = !isClearColor(style.backgroundColor) || (parseFloat(style.borderTopWidth) >= 1 && !isClearColor(style.borderTopColor));
        if (!hasDistinctSurface) {
            continue;
        }
        const label = readNormalizedLabel(element);
        if (label.length < 1 || label.length > 24) {
            continue;
        }
        const parent = element.parentElement;
        if (!parent) {
            continue;
        }
        if (!pillsByParent.has(parent)) {
            pillsByParent.set(parent, []);
        }
        pillsByParent.get(parent).push(element);
    }
    let pillCount = 0;
    for (const [parent, pills] of pillsByParent.entries()) {
        pillCount += pills.length;
        if (pills.length >= 5) {
            warnings.push({
                kind: "badge-pill-sprawl",
                element: describeElement(parent),
                message: `Container holds ${pills.length} pill badges in one group`,
            });
        }
    }
    metricsState.pillCount = pillCount;

    // action-overload: >= 8 peer buttons in one toolbar, or >= 2 competing solid primary CTAs
    const actionContainers = groups.filter((element) => {
        if (element.matches('[role="tablist"]')) {
            return false;
        }
        if (element.matches('header, [role="toolbar"], [role="menubar"]')) {
            return true;
        }
        const style = getStyle(element);
        return (style.display === "flex" || style.display === "inline-flex") && style.flexDirection.startsWith("row");
    });
    const reportedActionOverload = new WeakSet();
    for (const container of actionContainers) {
        if (reportedActionOverload.has(container) || isRuleIgnoredOnElement(container, "action-overload")) {
            continue;
        }
        const directButtons = [...container.children].filter(
            (child) =>
                child.matches('button, [role="button"]') &&
                isVisible(child) &&
                !child.disabled &&
                !isRuleIgnoredOnElement(child, "action-overload")
        );
        if (directButtons.length >= 8) {
            reportedActionOverload.add(container);
            warnings.push({
                kind: "action-overload",
                element: describeElement(container),
                message: `Toolbar/row exposes ${directButtons.length} peer action buttons without grouping`,
            });
            continue;
        }
        if (directButtons.length < 2) continue;
        const parentBg = compositeEffectiveBackground(container) || [255, 255, 255];
        const solidCtas = directButtons.filter((button) => {
            if (button.hasAttribute("aria-pressed") || button.hasAttribute("aria-selected")) {
                return false;
            }
            const label = readNormalizedLabel(button);
            if (label.length < 2) {
                return false;
            }
            const style = getStyle(button);
            const rgba = parseRgba(style.backgroundColor);
            if (!rgba || rgba[3] < 0.85) {
                return false;
            }
            return contrastRatio(rgba, parentBg) >= 4.5;
        });
        if (solidCtas.length >= 2) {
            reportedActionOverload.add(container);
            warnings.push({
                kind: "action-overload",
                element: describeElement(container),
                message: `${solidCtas.length} competing high-emphasis CTA buttons in the same row`,
            });
        }
    }

    // placeholder-copy: leaked template/broken JS render tokens outside code blocks
    const brokenCopyPatterns = [
        { pattern: /\[object Object\]/, label: "[object Object]" },
        { pattern: /\bInvalid Date\b/, label: "Invalid Date" },
        { pattern: /\bLorem ipsum\b/i, label: "Lorem ipsum" },
        { pattern: /(?:^|[\s:(])(?:\$|€|£)?NaN%?(?:$|[\s),.!?;])/, label: "NaN" },
        { pattern: /(?:\$|€|£)undefined\b|:\s*undefined(?:$|\s)/, label: "undefined" },
    ];
    for (const element of allElements) {
        const rect = getRect(element);
        if (rect.bottom < 0 || rect.top > viewportHeight || rect.right < 0 || rect.left > viewportWidth) {
            continue;
        }
        if (element.closest("code, pre, kbd, samp, script, style, textarea, input")) {
            continue;
        }
        const directText = [...element.childNodes]
            .filter((node) => node.nodeType === 3)
            .map((node) => node.textContent)
            .join(" ")
            .trim();
        if (!directText) {
            continue;
        }
        const hit = brokenCopyPatterns.find((entry) => entry.pattern.test(directText));
        if (hit) {
            findings.push({
                kind: "placeholder-copy",
                element: describeElement(element),
                message: `Visible text contains placeholder or broken value "${hit.label}"`,
            });
            highlightBoxes.push({ label: "BROKEN-TEXT", ...boxOf(rect) });
        }
    }

    // slop-copy (opt-in, auto-enabled in landing preset): generic AI marketing clichés
    if (evalOptions && evalOptions.slopCopy) {
        const slopCopyPatterns = [
            /\bin today's fast-paced\b/i,
            /\bin today's digital\b/i,
            /\bin today's rapidly evolving\b/i,
            /\brapidly evolving landscape\b/i,
            /\bever-evolving landscape\b/i,
            /\bunlock the power\b/i,
            /\bunlock the full potential\b/i,
            /\bunleash the power\b/i,
            /\bunleash your potential\b/i,
            /\bharness the power\b/i,
            /\belevate your\b/i,
            /\bsupercharge your\b/i,
            /\brevolutionize the way\b/i,
            /\bredefine the way\b/i,
            /\btransform the way you\b/i,
            /\beverything you need to\b/i,
            /\bbuilt for the modern\b/i,
            /\bdesigned to empower\b/i,
            /\ball-in-one platform\b/i,
            /\btake your [^.!?]{1,30} to the next level\b/i,
            /\bready to transform\b/i,
            /\bgame-changing\b/i,
            /\bgame changer\b/i,
            /\bparadigm shift\b/i,
            /\bseamless experience\b/i,
            /\bseamlessly integrate\b/i,
            /\beffortlessly manage\b/i,
            /\beffortlessly create\b/i,
            /\bdelve into\b/i,
            /\bdeep dive into\b/i,
            /\brich tapestry\b/i,
            /\bstands as a testament\b/i,
            /\bserves as a testament\b/i,
            /\bmore important than ever\b/i,
            /\bnow more than ever\b/i,
            /\bcannot be overstated\b/i,
            /\bgone are the days\b/i,
            /\blook no further\b/i,
            /\bwithout further ado\b/i,
            /\bholistic approach\b/i,
            /\bcomprehensive suite of\b/i,
            /\brobust and scalable\b/i,
            /\bcutting-edge technology\b/i,
            /\bcutting-edge solution\b/i,
            /\bbest-in-class\b/i,
            /\bworld-class\b/i,
            /\bclicking this button will\b/i,
            /\bclick this button to\b/i,
            /\bchoose the [^.!?]{1,40} you would like to\b/i,
            /\bselect the [^.!?]{1,40} you would like to\b/i,
            /\bwelcome back,\s*[a-z0-9_.-]{1,24}[.!]\s*here(?:'s| is) what(?:'s| is) happening\b/i,
            /\byour file will download automatically when it is ready\b/i,
        ];
        const copyTagSelector = 'h1, h2, h3, h4, p, blockquote, figcaption, [role="heading"]';
        let slopWarningCount = 0;
        for (const element of ctx.lookup(copyTagSelector)) {
            if (slopWarningCount >= 12) {
                break;
            }
            if (element.closest("code, pre, kbd, samp, script, style, textarea, input")) {
                continue;
            }
            if (element.querySelector("h1, h2, h3, h4, p, blockquote, figcaption")) {
                continue;
            }
            if (!isVisible(element)) {
                continue;
            }
            const normalizedCopy = (element.innerText || element.textContent || "")
                .replace(/\s+/g, " ")
                .replace(/\u2019/g, "'")
                .trim();
            if (!normalizedCopy) {
                continue;
            }
            for (const pattern of slopCopyPatterns) {
                const match = pattern.exec(normalizedCopy);
                if (match) {
                    warnings.push({
                        kind: "slop-copy",
                        element: describeElement(element),
                        message: `Copy uses generic AI marketing cliché "${match[0]}"`,
                    });
                    slopWarningCount += 1;
                    break;
                }
            }
        }
    }

    // distorted-image: raster images stretched via object-fit: fill
    for (const image of ctx.lookup("img")) {
        if (!isVisible(image) || !image.complete || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
            continue;
        }
        const srcValue = (image.getAttribute("src") || "").trim();
        if (/\.svg(?:[?#]|$)/i.test(srcValue) || /^data:image\/svg/i.test(srcValue)) {
            continue;
        }
        const style = getStyle(image);
        if (style.objectFit !== "fill") {
            continue;
        }
        const box = getRect(image);
        if (box.width < 32 || box.height < 32) {
            continue;
        }
        const naturalRatio = image.naturalWidth / image.naturalHeight;
        const renderedRatio = box.width / box.height;
        const distortion = Math.max(naturalRatio / renderedRatio, renderedRatio / naturalRatio);
        if (distortion >= 1.35) {
            findings.push({
                kind: "distorted-image",
                element: describeElement(image),
                message: `Image stretched ${distortion.toFixed(2)}x (natural ${image.naturalWidth}x${image.naturalHeight} rendered at ${Math.round(box.width)}x${Math.round(box.height)} with object-fit: fill)`,
            });
            highlightBoxes.push({ label: "STRETCHED", ...boxOf(box) });
        }
    }

    // unlabeled-input: form controls missing accessible label
    for (const control of ctx.select("input, select, textarea")) {
        if (!control.matches('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]), select, textarea')) {
            continue;
        }
        if (control.disabled || control.getAttribute("aria-hidden") === "true") {
            continue;
        }
        const hasLabelEl = Boolean(control.labels && control.labels.length > 0);
        const hasAriaLabel = Boolean((control.getAttribute("aria-label") || "").trim());
        const hasLabelledBy = Boolean((control.getAttribute("aria-labelledby") || "").trim());
        const hasTitle = Boolean((control.getAttribute("title") || "").trim());
        if (hasLabelEl || hasAriaLabel || hasLabelledBy || hasTitle) {
            continue;
        }
        const hasPlaceholder = Boolean((control.getAttribute("placeholder") || "").trim());
        const controlRect = getRect(control);
        if (!hasPlaceholder) {
            findings.push({
                kind: "unlabeled-input",
                element: describeElement(control),
                message: `Form control ${describeElement(control)} has no label, aria-label, or placeholder`,
            });
            highlightBoxes.push({ label: "NO-LABEL", ...boxOf(controlRect) });
        } else {
            warnings.push({
                kind: "unlabeled-input",
                element: describeElement(control),
                message: `Form control relies on placeholder only ("${control.getAttribute("placeholder").trim().slice(0, 32)}") without a label`,
            });
        }
    }

    // crowded-targets: WCAG 2.2 SC 2.5.8 target spacing for controls under 24x24px
    const isInlineExemptLink = (item) =>
        item.element.matches("a[href]") &&
        readNormalizedLabel(item.element).length >= 2 &&
        item.box.width >= 20 &&
        item.box.height >= 14 &&
        isClearColor(getStyle(item.element).backgroundColor) &&
        parseFloat(getStyle(item.element).borderTopWidth) === 0;
    const targetPool = interactiveBoxes.filter((item) => !isInlineExemptLink(item));
    const seenCrowdedPairs = new Set();
    const nearby = ctx.pairs(targetPool, true);
    for (let firstIndex = 0; firstIndex < targetPool.length; firstIndex += 1) {
        const first = targetPool[firstIndex];
        const firstSmall = first.box.width < 24 || first.box.height < 24;
        const neighbors = nearby?.[firstIndex];
        const end = neighbors ? neighbors.length : targetPool.length;
        for (let cursor = neighbors ? 0 : firstIndex + 1; cursor < end; cursor++) {
            const secondIndex = neighbors ? neighbors[cursor] : cursor;
            const second = targetPool[secondIndex];
            const secondSmall = second.box.width < 24 || second.box.height < 24;
            if (!firstSmall && !secondSmall) {
                continue;
            }
            if (first.floatingLayer !== second.floatingLayer) {
                continue;
            }
            if (first.element.contains(second.element) || second.element.contains(first.element)) {
                continue;
            }
            const firstCenterX = first.box.left + first.box.width / 2;
            const firstCenterY = first.box.top + first.box.height / 2;
            const secondCenterX = second.box.left + second.box.width / 2;
            const secondCenterY = second.box.top + second.box.height / 2;
            const distance = Math.hypot(firstCenterX - secondCenterX, firstCenterY - secondCenterY);
            if (Math.round(distance) < 24) {
                const pairKey = `${describeElement(first.element)}||${describeElement(second.element)}`;
                if (!seenCrowdedPairs.has(pairKey)) {
                    seenCrowdedPairs.add(pairKey);
                    warnings.push({
                        kind: "crowded-targets",
                        element: `${describeElement(first.element)} & ${describeElement(second.element)}`,
                        message: `Small targets are ${Math.round(distance)}px apart center-to-center (< 24px WCAG 2.2 minimum)`,
                    });
                }
            }
        }
    }

    // nested-card-depth: card-in-card-in-card soup (>= 3 visual card borders/shadows/surfaces)
    const isVisualCard = (element) => {
        const rect = getRect(element);
        if (rect.width < 160 || rect.height < 40 || rect.height >= viewportHeight * 0.9) return false;
        if (!element.matches("section, article, div, aside, li")) {
            return false;
        }
        if (element.matches('header, nav, footer, dialog, [role="dialog"], [role="menu"], [role="listbox"]')) {
            return false;
        }
        if (getFloatingLayer(element) !== null) {
            return false;
        }
        const style = getStyle(element);
        const radius = parseFloat(style.borderTopLeftRadius) || 0;
        if (radius < 4) return false;
        const hasBorder = parseFloat(style.borderTopWidth) >= 1 && !isClearColor(style.borderTopColor);
        if (hasBorder && radius >= 4) {
            return true;
        }
        if (style.boxShadow !== "none" && radius >= 4) {
            return true;
        }
        const paddingLeft = parseFloat(style.paddingLeft) || 0;
        const paddingTop = parseFloat(style.paddingTop) || 0;
        if (radius >= 6 && paddingLeft >= 8 && paddingTop >= 8) {
            const ownBg = parseRgba(style.backgroundColor);
            const parentBg = element.parentElement ? compositeEffectiveBackground(element.parentElement) : null;
            if (
                ownBg &&
                ownBg[3] >= 0.9 &&
                parentBg &&
                Math.abs(ownBg[0] - parentBg[0]) + Math.abs(ownBg[1] - parentBg[1]) + Math.abs(ownBg[2] - parentBg[2]) >= 12
            ) {
                return true;
            }
        }
        return false;
    };
    const visualCardCache = new WeakMap();
    const getCardDepth = (element) => {
        if (!element || element === document.body || element === document.documentElement) {
            return 0;
        }
        if (visualCardCache.has(element)) {
            return visualCardCache.get(element);
        }
        const depth = (isVisualCard(element) ? 1 : 0) + getCardDepth(element.parentElement);
        visualCardCache.set(element, depth);
        return depth;
    };
    const reportedDeepCardRoots = new Set();
    for (const element of allElements) {
        if (!isVisualCard(element)) {
            continue;
        }
        // A row of captions crossing a card's bottom border. Require two
        // separate labels so a floating badge cannot trigger this warning.
        const bottom = getRect(element).bottom;
        if (getStyle(element).overflowY === "visible" && parseFloat(getStyle(element).borderBottomWidth) >= 1 &&
            element.scrollHeight > element.clientHeight + 2 && !isRuleIgnoredOnElement(element,"card-label-overflow")) {
            const row = element.lastElementChild;
            if (row && row.childElementCount >= 2 && row.childElementCount <= 8 &&
                /^(static|relative)$/.test(getStyle(row).position) && getStyle(row).overflowY === "visible") {
                const labels = [];
                for (const cell of row.children) {
                    const label = cell.lastElementChild ?? cell;
                    if (!isVisible(label) || label.childElementCount ||
                        ![cell,label].every(node=>/^(static|relative)$/.test(getStyle(node).position) &&
                            getStyle(node).overflowY === "visible" && getStyle(node).transform === "none")) continue;
                    const text = getTightTextRect(label);
                    if (text && text.top < bottom && text.bottom > bottom+2) labels.push(text);
                }
                if (labels.some(a=>labels.some(b=>a.right < b.left && Math.abs(a.bottom-b.bottom)<3))) {
                    const excess = Math.round(Math.max(...labels.map(text=>text.bottom))-bottom);
                    warnings.push({kind:"card-label-overflow",element:describeElement(element),
                        selector:buildCssSelector(element),box:boxOf(getRect(element)),
                        message:labels.length+" labels cross the bottom border by up to "+excess+"px"});
                }
            }
        }
        const depth = getCardDepth(element);
        if (depth === 3) {
            const key = describeElement(element);
            if (!reportedDeepCardRoots.has(key)) {
                reportedDeepCardRoots.add(key);
                warnings.push({
                    kind: "nested-card-depth",
                    element: key,
                    message: `Card nested ${depth} levels deep inside bordered/elevated cards`,
                });
            }
        }
    }

    // weak-hierarchy: inverted/flat H1 or bad prose measure (micro text < 11px handled by micro-text-floor)
    const firstHeading = allElements.find((element) => element.matches("h1"));
    const bodyParagraph = allElements.find(
        (element) => element.matches("p") && (element.innerText || element.textContent || "").trim().length >= 40
    );
    if (firstHeading && bodyParagraph) {
        const headingSize = parseFloat(getStyle(firstHeading).fontSize) || 16;
        const bodySize = parseFloat(getStyle(bodyParagraph).fontSize) || 16;
        if (headingSize <= bodySize + 1) {
            warnings.push({
                kind: "weak-hierarchy",
                element: describeElement(firstHeading),
                message: `H1 font size (${headingSize}px) is barely larger than body text (${bodySize}px)`,
            });
        }
    }
    for (const element of ctx.select("p")) {
        const directText = ctx.directText(element);
        if (directText.length < 140) {
            continue;
        }
        const fontSize = parseFloat(getStyle(element).fontSize) || 16;
        const rect = getRect(element);
        if (rect.width > fontSize * 65) {
            warnings.push({
                kind: "weak-hierarchy",
                element: describeElement(element),
                message: `Paragraph measure is too wide (${Math.round(rect.width)}px > ${Math.round(fontSize * 65)}px for ${Math.round(fontSize)}px font)`,
            });
        } else if (rect.width < 120 && countTextLines(element) >= 4) {
            warnings.push({
                kind: "weak-hierarchy",
                element: describeElement(element),
                message: `Paragraph column is crushed narrow (${Math.round(rect.width)}px across ${countTextLines(element)} lines)`,
            });
        }
    }

    // missing-alt-text: WCAG 1.1.1 loaded visible <img> missing alt attribute entirely
    for (const image of ctx.lookup("img")) {
        if (!isVisible(image) || !image.complete || image.naturalWidth <= 0) {
            continue;
        }
        if (image.getAttribute("aria-hidden") === "true") {
            continue;
        }
        const role = (image.getAttribute("role") || "").toLowerCase();
        if (role === "presentation" || role === "none") {
            continue;
        }
        const box = getRect(image);
        if (box.width < 24 || box.height < 24) {
            continue;
        }
        if (!image.hasAttribute("alt")) {
            warnings.push({
                kind: "missing-alt-text",
                element: describeElement(image),
                message: `Visible image is missing an alt attribute (use alt="" if decorative)`,
            });
        }
    }

    // failed-stylesheet: active <link rel="stylesheet"> that failed to populate link.sheet
    for (const linkElement of ctx.lookup('link[rel~="stylesheet"]')) {
        if (linkElement.disabled) {
            continue;
        }
        const mediaAttr = (linkElement.getAttribute("media") || "").trim();
        if (mediaAttr && typeof window.matchMedia === "function" && !window.matchMedia(mediaAttr).matches) {
            continue;
        }
        if (linkElement.sheet === null && linkElement.getAttribute("href")) {
            findings.push({
                kind: "failed-stylesheet",
                element: describeElement(linkElement),
                message: `Stylesheet failed to load: ${linkElement.getAttribute("href")}`,
            });
        }
    }

    // webfont-failure: loaded document.fonts entries in error state used by visible text (never flag unloaded subsets)
    if (document.fonts && typeof document.fonts.forEach === "function") {
        const erroredFamilies = new Set();
        document.fonts.forEach((fontFace) => {
            if (fontFace && fontFace.status === "error" && fontFace.family) {
                erroredFamilies.add(fontFace.family.replace(/^['"]|['"]$/g, "").trim().toLowerCase());
            }
        });
        if (erroredFamilies.size > 0) {
            const matchedErrorFamilies = new Set();
            for (const element of allElements) {
                const familyList = (getStyle(element).fontFamily || "")
                    .split(",")
                    .map((entry) => entry.replace(/^['"]|['"]$/g, "").trim().toLowerCase());
                for (const family of familyList) {
                    if (erroredFamilies.has(family)) {
                        matchedErrorFamilies.add(family);
                    }
                }
            }
            for (const family of matchedErrorFamilies) {
                findings.push({
                    kind: "webfont-failure",
                    element: `font "${family}"`,
                    message: `Webfont "${family}" failed to load (status: error)`,
                });
            }
        }
    }

    // dark-mode-native-control-mismatch: dark root/body without effective color-scheme: dark
    const rootElement = document.documentElement;
    const bodyElement = document.body;
    const toLuminance = (rgb) => {
        const chan = (value) => {
            const normalized = Math.max(0, Math.min(255, value)) / 255;
            return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * chan(rgb[0]) + 0.7152 * chan(rgb[1]) + 0.0722 * chan(rgb[2]);
    };
    const rootBg = bodyElement ? compositeEffectiveBackground(bodyElement) : null;
    if (rootBg) {
        const rootBgLum = toLuminance(rootBg);
        const textLums = [];
        for (const element of allElements) {
            if (!element.matches("h1, h2, h3, p, span, a, li")) {
                continue;
            }
            const directText = [...element.childNodes]
                .filter((node) => node.nodeType === 3)
                .map((node) => node.textContent.trim())
                .join("")
                .trim();
            if (directText.length < 4) {
                continue;
            }
            const fgRgba = parseRgba(getStyle(element).color);
            if (fgRgba && fgRgba[3] >= 0.5) {
                textLums.push(toLuminance(fgRgba));
                if (textLums.length >= 20) {
                    break;
                }
            }
        }
        textLums.sort((first, second) => first - second);
        const medianTextLum = textLums.length > 0 ? textLums[Math.floor(textLums.length / 2)] : 0;
        if (rootBgLum < 0.12 && medianTextLum > 0.5) {
            ctx.metricsState.darkSurface = true;
            const rootScheme = (getStyle(rootElement).colorScheme || "normal").trim().toLowerCase();
            const osPrefersDark =
                typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
            const darkSchemeActive =
                rootScheme.includes("dark") && (!rootScheme.includes("light") || osPrefersDark);
            if (!darkSchemeActive) {
                const mismatchedControls = allElements.filter((control) => {
                    if (!control.matches("select, input, textarea")) {
                        return false;
                    }
                    if (control.matches('input[type="hidden"], input[type="button"], input[type="submit"], input[type="reset"]')) {
                        return false;
                    }
                    const controlStyle = getStyle(control);
                    const controlScheme = (controlStyle.colorScheme || "").trim().toLowerCase();
                    if (controlScheme.includes("dark") && (!controlScheme.includes("light") || osPrefersDark)) {
                        return false;
                    }
                    if (control.matches('select, input[type="date"], input[type="time"], input[type="month"], input[type="week"], input[type="color"]')) {
                        return true;
                    }
                    const controlBg = parseRgba(controlStyle.backgroundColor);
                    return Boolean(controlBg && controlBg[3] >= 0.8 && toLuminance(controlBg) > 0.65);
                });
                if (mismatchedControls.length > 0) {
                    findings.push({
                        kind: "dark-mode-native-control-mismatch",
                        element: describeElement(mismatchedControls[0]),
                        message: `Dark page (bg lum ${rootBgLum.toFixed(2)}) lacks color-scheme: dark on :root, leaving native control(s) light`,
                    });
                } else if (
                    document.documentElement.scrollHeight > window.innerHeight + 20 &&
                    (getStyle(rootElement).scrollbarColor || "auto") === "auto"
                ) {
                    warnings.push({
                        kind: "dark-mode-native-control-mismatch",
                        element: "html",
                        message: `Scrollable dark page lacks color-scheme: dark (root color-scheme is "${rootScheme}")`,
                    });
                }
            }
        }
    }

    // unsized-media: visible above/near-the-fold raster <img> or <video> lacking intrinsic size/aspect-ratio reservation
    for (const media of ctx.select("img, video")) {
        if (media.tagName !== "IMG" && media.tagName !== "VIDEO") {
            continue;
        }
        if (isRuleIgnoredOnElement(media, "unsized-media")) {
            continue;
        }
        if (media.tagName === "IMG") {
            const rawSrc = (media.getAttribute("src") || "").trim();
            if (!rawSrc || /^data:/i.test(rawSrc) || /\.svg(?:$|\?|#)/i.test(rawSrc)) {
                continue;
            }
        }
        const rect = getRect(media);
        if (rect.width < 120 || rect.height < 80 || rect.top > viewportHeight * 1.5) {
            continue;
        }
        const hasHtmlWidth = media.hasAttribute("width") && Number(media.getAttribute("width")) > 0;
        const hasHtmlHeight = media.hasAttribute("height") && Number(media.getAttribute("height")) > 0;
        if (hasHtmlWidth && hasHtmlHeight) {
            continue;
        }
        const style = getStyle(media);
        if (style.aspectRatio && style.aspectRatio !== "auto") {
            continue;
        }
        if (style.position === "absolute" || style.position === "fixed") {
            continue;
        }
        const inlineHeight = media.style?.height && media.style.height !== "auto";
        const parent = media.parentElement;
        const parentStyle = parent ? getStyle(parent) : null;
        const parentHasAspect = Boolean(parentStyle && parentStyle.aspectRatio && parentStyle.aspectRatio !== "auto");
        const fitConstrained =
            (style.objectFit === "cover" || style.objectFit === "contain") &&
            ((media.style?.height && media.style.height !== "auto") ||
                Boolean(parentStyle && parentStyle.height && parentStyle.height !== "auto" && parentStyle.overflow !== "visible"));
        if (inlineHeight || parentHasAspect || fitConstrained) {
            continue;
        }
        const mediaNoun = media.tagName === "VIDEO" ? "Video" : "Image";
        warnings.push({
            kind: "unsized-media",
            element: describeElement(media),
            message: `${mediaNoun} ${describeElement(media)} (${Math.round(rect.width)}x${Math.round(rect.height)}px) lacks width/height attributes or CSS aspect-ratio, risking CLS`,
        });
    }

    // non-concentric-radius: nested rounded surface/media corners violating R_inner ~= max(0, R_outer - outerInset)
    const parseUniformCornerRadius = (rawValue) => {
        const cleaned = String(rawValue || "").trim();
        if (!cleaned) {
            return 0;
        }
        if (cleaned.includes(" ")) {
            const parts = cleaned.split(/\s+/);
            const first = parseFloat(parts[0]);
            const second = parseFloat(parts[1]);
            if (!Number.isFinite(first) || !Number.isFinite(second) || Math.abs(first - second) > 0.5) {
                return null;
            }
            return first;
        }
        if (cleaned.endsWith("%")) {
            return null;
        }
        const value = parseFloat(cleaned);
        return Number.isFinite(value) ? value : 0;
    };
    const isPillOrCircleCorner = (radius, rect) => radius >= Math.min(rect.width, rect.height) / 2 - 1;
    const hasVisibleOuterSurface = (element, style) => {
        const borderTop = parseFloat(style.borderTopWidth) > 0 && !isClearColor(style.borderTopColor);
        const borderRight = parseFloat(style.borderRightWidth) > 0 && !isClearColor(style.borderRightColor);
        const borderBottom = parseFloat(style.borderBottomWidth) > 0 && !isClearColor(style.borderBottomColor);
        const borderLeft = parseFloat(style.borderLeftWidth) > 0 && !isClearColor(style.borderLeftColor);
        if (borderTop || borderRight || borderBottom || borderLeft) {
            return true;
        }
        if (style.boxShadow && style.boxShadow !== "none") {
            return true;
        }
        const parentBg = element.parentElement ? getStyle(element.parentElement).backgroundColor : "";
        return !isClearColor(style.backgroundColor) && style.backgroundColor !== parentBg;
    };
    const cornerSpecs = [
        { name: "top-left", prop: "borderTopLeftRadius", dx: (parentBox, childBox) => childBox.left - parentBox.left, dy: (parentBox, childBox) => childBox.top - parentBox.top },
        { name: "top-right", prop: "borderTopRightRadius", dx: (parentBox, childBox) => parentBox.right - childBox.right, dy: (parentBox, childBox) => childBox.top - parentBox.top },
        { name: "bottom-right", prop: "borderBottomRightRadius", dx: (parentBox, childBox) => parentBox.right - childBox.right, dy: (parentBox, childBox) => parentBox.bottom - childBox.bottom },
        { name: "bottom-left", prop: "borderBottomLeftRadius", dx: (parentBox, childBox) => childBox.left - parentBox.left, dy: (parentBox, childBox) => parentBox.bottom - childBox.bottom },
    ];
    let concentricWarnings = 0;
    const checkedConcentricPairs = new Set();
    for (const parent of allElements) {
        if (concentricWarnings >= 3) {
            break;
        }
        if (!parent.matches("section, article, div, aside, figure, dialog, li") || !isVisible(parent)) {
            continue;
        }
        if (isRuleIgnoredOnElement(parent, "non-concentric-radius")) {
            continue;
        }
        const parentRect = getRect(parent);
        if (parentRect.width < 120 || parentRect.height < 64) {
            continue;
        }
        const parentStyle = getStyle(parent);
        if (!hasVisibleOuterSurface(parent, parentStyle)) {
            continue;
        }
        const outerRadii = cornerSpecs.map((spec) => parseUniformCornerRadius(parentStyle[spec.prop]));
        if (!outerRadii.some((value) => value !== null && value >= 10 && !isPillOrCircleCorner(value, parentRect))) {
            continue;
        }
        const childCandidates = [];
        for (const child of parent.children) {
            childCandidates.push(child);
            if (!child.matches("button, a, input, select, textarea, [role='button'], [role='tab']") && child.children.length <= 3) {
                for (const grandchild of child.children) {
                    childCandidates.push(grandchild);
                }
            }
        }
        for (const child of childCandidates) {
            if (concentricWarnings >= 3) {
                break;
            }
            if (!child.matches("div, section, article, figure, img, picture, video, canvas, pre")) {
                continue;
            }
            if (child.matches("button, a, input, select, textarea, [role='button'], [role='tab']") || !isVisible(child)) {
                continue;
            }
            if (isRuleIgnoredOnElement(child, "non-concentric-radius")) {
                continue;
            }
            const childRect = getRect(child);
            if (childRect.width < 80 || childRect.height < 48 || childRect.width / parentRect.width < 0.65) {
                continue;
            }
            const childStyle = getStyle(child);
            const childHasSurface =
                hasVisibleOuterSurface(child, childStyle) ||
                child.matches("img, picture, video, canvas, pre");
            if (!childHasSurface) {
                continue;
            }
            const pairKey = `${describeElement(parent)}->${describeElement(child)}`;
            if (checkedConcentricPairs.has(pairKey)) {
                continue;
            }
            for (let index = 0; index < cornerSpecs.length; index += 1) {
                const spec = cornerSpecs[index];
                const outerRadius = outerRadii[index];
                if (outerRadius === null || outerRadius < 10 || isPillOrCircleCorner(outerRadius, parentRect)) {
                    continue;
                }
                const innerRadius = parseUniformCornerRadius(childStyle[spec.prop]);
                if (innerRadius === null || innerRadius < 6 || isPillOrCircleCorner(innerRadius, childRect)) {
                    continue;
                }
                const dx = spec.dx(parentRect, childRect);
                const dy = spec.dy(parentRect, childRect);
                if (dx < 4 || dx > 16 || dy < 4 || dy > 16 || Math.abs(dx - dy) > 6) {
                    continue;
                }
                const outerInset = (dx + dy) / 2;
                if (outerInset >= outerRadius) {
                    continue;
                }
                const expectedRadius = Math.max(0, outerRadius - outerInset);
                const isPinched =
                    innerRadius >= outerRadius ||
                    (innerRadius >= outerRadius - 2 && innerRadius - expectedRadius >= 5 && outerInset <= 12);
                if (isPinched) {
                    checkedConcentricPairs.add(pairKey);
                    concentricWarnings += 1;
                    warnings.push({
                        kind: "non-concentric-radius",
                        element: describeElement(child),
                        selector: buildCssSelector(child),
                        box: boxOf(childRect),
                        message: `Inner ${spec.name} radius ${Math.round(innerRadius)}px inside ${Math.round(outerRadius)}px frame with ${Math.round(outerInset)}px inset breaks concentricity; use ~${Math.round(expectedRadius)}px`,
                    });
                    break;
                }
            }
        }
    }

    // orphan-radio-input: standalone unnamed radio or unchecked lone radio in its form/document group
    const radioCountsByScope = new WeakMap();
    const allRadios = ctx.lookup('input[type="radio"]');
    for (const radio of allRadios) {
        const scope = radio.form || document;
        const radioName = String(radio.name || "").trim();
        if (!radioName) {
            continue;
        }
        let map = radioCountsByScope.get(scope);
        if (!map) {
            map = new Map();
            radioCountsByScope.set(scope, map);
        }
        map.set(radioName, (map.get(radioName) || 0) + 1);
    }
    let orphanRadioWarnings = 0;
    for (const element of ctx.select("input")) {
        if (orphanRadioWarnings >= 3) {
            break;
        }
        if (element.tagName !== "INPUT" || String(element.type || "").toLowerCase() !== "radio" || !isVisible(element)) {
            continue;
        }
        if (isRuleIgnoredOnElement(element, "orphan-radio-input")) {
            continue;
        }
        const radioName = String(element.name || "").trim();
        if (!radioName) {
            orphanRadioWarnings += 1;
            warnings.push({
                kind: "orphan-radio-input",
                element: describeElement(element),
                selector: buildCssSelector(element),
                box: boxOf(getRect(element)),
                message: `Standalone unnamed radio input ${describeElement(element)} cannot belong to a mutual-exclusion group`,
            });
            continue;
        }
        const scope = element.form || document;
        const groupCount = radioCountsByScope.get(scope)?.get(radioName) || 0;
        if (groupCount === 1 && !element.checked) {
            orphanRadioWarnings += 1;
            warnings.push({
                kind: "orphan-radio-input",
                element: describeElement(element),
                selector: buildCssSelector(element),
                box: boxOf(getRect(element)),
                message: `Lone unchecked radio "${radioName}" cannot be unchecked once selected; use a checkbox or add sibling options`,
            });
        }
    }

    // status-badge-noise: repeated list/table rows stamped with routine status pills instead of reserving badges for exceptions
    const routineStatusPattern = /^(active|delivered|on\s*time|completed|complete|done|success(?:ful)?|healthy|online|paid|confirmed|verified|enabled|published|ready|ok|normal|synced|up|pass(?:ed)?|good|open|live|current|valid|approved)$/i;
    const isRowBadgeElement = (candidate) => {
        if (!candidate.matches("span, small, div")) {
            return false;
        }
        if (candidate.querySelector("button, a, input, select, textarea, [role='button']")) {
            return false;
        }
        if (!isVisible(candidate)) {
            return false;
        }
        const badgeRect = getRect(candidate);
        if (badgeRect.height < 14 || badgeRect.height > 32 || badgeRect.width < 16 || badgeRect.width > 160) {
            return false;
        }
        const badgeLabel = readNormalizedLabel(candidate);
        if (badgeLabel.length < 1 || badgeLabel.length > 24) {
            return false;
        }
        const badgeStyle = getStyle(candidate);
        const radius = parseFloat(badgeStyle.borderTopLeftRadius) || 0;
        const backgroundRgba = parseRgba(badgeStyle.backgroundColor);
        const hasVisibleFill = Boolean(backgroundRgba && backgroundRgba[3] >= 0.08 && !isClearColor(badgeStyle.backgroundColor));
        const hasVisibleBorder = parseFloat(badgeStyle.borderTopWidth) >= 1 && !isClearColor(badgeStyle.borderTopColor);
        if (!hasVisibleFill && !hasVisibleBorder) {
            return false;
        }
        if (radius >= 6) {
            return true;
        }
        if (hasVisibleFill && backgroundRgba) {
            const chroma = Math.max(backgroundRgba[0], backgroundRgba[1], backgroundRgba[2]) - Math.min(backgroundRgba[0], backgroundRgba[1], backgroundRgba[2]);
            return chroma >= 20;
        }
        return false;
    };
    const isVerticalRowStack = (children) => {
        if (children.length < 4) {
            return false;
        }
        const firstRect = getRect(children[0]);
        if (firstRect.width < 180 || firstRect.height < 28 || firstRect.height > 160) {
            return false;
        }
        let previousTop = firstRect.top;
        for (let rowIndex = 1; rowIndex < children.length; rowIndex += 1) {
            const rowRect = getRect(children[rowIndex]);
            if (Math.abs(rowRect.width - firstRect.width) > 24 || rowRect.height < 28 || rowRect.height > 160) {
                return false;
            }
            if (rowRect.top < previousTop + 16) {
                return false;
            }
            previousTop = rowRect.top;
        }
        return true;
    };
    let statusBadgeNoiseWarnings = 0;
    const reportedStatusBadgeContainers = new Set();
    for (const container of groups) {
        if (statusBadgeNoiseWarnings >= 3) {
            break;
        }
        if (isRuleIgnoredOnElement(container, "status-badge-noise")) {
            continue;
        }
        let candidateRows = [];
        if (container.matches("tbody")) {
            candidateRows = [...container.children].filter((child) => child.matches("tr") && isVisible(child));
        } else if (container.matches('ul, ol, [role="list"]')) {
            candidateRows = [...container.children].filter((child) => child.matches('li, [role="listitem"]') && isVisible(child));
        } else if (container.matches("div, section, main, article")) {
            const directRows = [...container.children].filter(
                (child) => child.matches("div, article, section") && isVisible(child)
            );
            if (isVerticalRowStack(directRows)) {
                candidateRows = directRows;
            }
        }
        if (candidateRows.length < 4) {
            continue;
        }
        let badgedRowCount = 0;
        let routineBadgedRowCount = 0;
        let sampleRoutineLabel = "";
        for (const row of candidateRows) {
            const badges = [...row.querySelectorAll("span, small, div")].filter(isRowBadgeElement);
            if (badges.length === 0) {
                continue;
            }
            badgedRowCount += 1;
            const routineBadge = badges.find((badge) => routineStatusPattern.test(readNormalizedLabel(badge)));
            if (routineBadge) {
                routineBadgedRowCount += 1;
                if (!sampleRoutineLabel) {
                    sampleRoutineLabel = readNormalizedLabel(routineBadge);
                }
            }
        }
        if (badgedRowCount / candidateRows.length < 0.8) {
            continue;
        }
        if (badgedRowCount === 0 || routineBadgedRowCount / badgedRowCount < 0.5) {
            continue;
        }
        const containerKey = describeElement(container);
        if (reportedStatusBadgeContainers.has(containerKey)) {
            continue;
        }
        reportedStatusBadgeContainers.add(containerKey);
        statusBadgeNoiseWarnings += 1;
        warnings.push({
            kind: "status-badge-noise",
            element: containerKey,
            selector: buildCssSelector(container),
            box: boxOf(getRect(container)),
            message: `List stamps status badges on ${badgedRowCount}/${candidateRows.length} rows (${routineBadgedRowCount} routine states like "${sampleRoutineLabel}"); reserve badges for exceptions`,
        });
    }

    // decorative-left-border: repeated or rainbow thick colored left accent borders on sibling cards/rows
    const colorChroma = (rgba) => Math.max(rgba[0], rgba[1], rgba[2]) - Math.min(rgba[0], rgba[1], rgba[2]);
    let leftBorderWarnings = 0;
    const reportedLeftBorderContainers = new Set();
    for (const container of groups) {
        if (leftBorderWarnings >= 3) {
            break;
        }
        if (container.closest('nav, [role="tablist"], pre, code, table')) {
            continue;
        }
        if (isRuleIgnoredOnElement(container, "decorative-left-border")) {
            continue;
        }
        const candidateChildren = [...container.children].filter(
            (child) => child.matches("div, li, article, section, aside") && isVisible(child)
        );
        if (candidateChildren.length < 2) {
            continue;
        }
        const qualifyingChildren = [];
        const colorBuckets = new Set();
        for (const child of candidateChildren) {
            if (child.matches('blockquote, nav, [role="alert"], [aria-current="page"], [aria-selected="true"]')) {
                continue;
            }
            if (isRuleIgnoredOnElement(child, "decorative-left-border")) {
                continue;
            }
            const childRect = getRect(child);
            if (childRect.width < 180 || childRect.height < 36) {
                continue;
            }
            const childStyle = getStyle(child);
            const leftWidth = parseFloat(childStyle.borderLeftWidth) || 0;
            const topWidth = parseFloat(childStyle.borderTopWidth) || 0;
            const rightWidth = parseFloat(childStyle.borderRightWidth) || 0;
            const bottomWidth = parseFloat(childStyle.borderBottomWidth) || 0;
            if (leftWidth < 3 || topWidth > 1.5 || rightWidth > 1.5 || bottomWidth > 1.5) {
                continue;
            }
            const leftRgba = parseRgba(childStyle.borderLeftColor);
            if (!leftRgba || leftRgba[3] < 0.5 || colorChroma(leftRgba) < 35) {
                continue;
            }
            qualifyingChildren.push(child);
            const bucket = `${Math.round(leftRgba[0] / 32)},${Math.round(leftRgba[1] / 32)},${Math.round(leftRgba[2] / 32)}`;
            colorBuckets.add(bucket);
        }
        const isRainbowSet = qualifyingChildren.length >= 2 && colorBuckets.size >= 2;
        const isRepeatedSet = qualifyingChildren.length >= 3;
        if (!isRainbowSet && !isRepeatedSet) {
            continue;
        }
        const containerKey = describeElement(container);
        if (reportedLeftBorderContainers.has(containerKey)) {
            continue;
        }
        reportedLeftBorderContainers.add(containerKey);
        leftBorderWarnings += 1;
        const targetChild = qualifyingChildren[0];
        const reasonLabel = isRainbowSet
            ? `${colorBuckets.size} distinct accent colors across ${qualifyingChildren.length} cards`
            : `${qualifyingChildren.length} sibling cards with thick colored left borders`;
        warnings.push({
            kind: "decorative-left-border",
            element: describeElement(targetChild),
            selector: buildCssSelector(targetChild),
            box: boxOf(getRect(targetChild)),
            message: `Decorative left accent borders detected (${reasonLabel}); use uniform neutral framing or typography instead`,
        });
    }

    // Impeccable rendered-DOM anti-slop detectors (warnings, all respect data-loupe-ignore)
    const hasFourSidedVisibleBorder = (style) => {
        const sides = [
            [parseFloat(style.borderTopWidth) || 0, style.borderTopStyle, style.borderTopColor],
            [parseFloat(style.borderRightWidth) || 0, style.borderRightStyle, style.borderRightColor],
            [parseFloat(style.borderBottomWidth) || 0, style.borderBottomStyle, style.borderBottomColor],
            [parseFloat(style.borderLeftWidth) || 0, style.borderLeftStyle, style.borderLeftColor],
        ];
        return sides.every(([w, st, col]) => w >= 0.9 && st !== "none" && st !== "hidden" && !isClearColor(col));
    };
    const isCardLike = (el) => {
        if (el.matches('body, html, input, select, textarea, button, table, thead, tbody, tr, td, th, dialog, [role="dialog"], [role="menu"], [role="listbox"], [role="tooltip"]')) {
            return false;
        }
        const rect = getRect(el);
        if (rect.width < 120 || rect.height < 60) {
            return false;
        }
        return hasFourSidedVisibleBorder(getStyle(el));
    };
    const reportedNestedCards = new WeakSet();
    for (const element of allElements) {
        if (!isVisible(element)) {
            continue;
        }
        const style = getStyle(element);
        const rect = getRect(element);
        const directText = ctx.directText(element);

        // gradient-text-slop: background-clip: text with gradient background and transparent text fill (skip animated working shimmers)
        if (
            directText.length >= 2 &&
            !isRuleIgnoredOnElement(element, "gradient-text-slop") &&
            !(typeof element.getAnimations === "function" && element.getAnimations().some((a) => a.playState === "running")) &&
            ((style.backgroundClip || "").includes("text") || (style.webkitBackgroundClip || "").includes("text")) &&
            (style.backgroundImage || "").includes("gradient(")
        ) {
            const fillRgba = parseRgba(style.webkitTextFillColor || style.color);
            const textRgba = parseRgba(style.color);
            if ((fillRgba && fillRgba[3] < 0.15) || (textRgba && textRgba[3] < 0.15)) {
                warnings.push({
                    kind: "gradient-text-slop",
                    element: describeElement(element),
                    selector: buildCssSelector(element),
                    box: boxOf(rect),
                    message: "Gradient text fill detected; use solid high-contrast ink instead",
                });
            }
        }

        // side-tab-border: single box with thick colored left border and hairline/no border on other 3 sides
        if (
            rect.width >= 80 &&
            rect.height >= 28 &&
            !element.matches('blockquote, nav, [role="alert"], [aria-current="page"], [aria-selected="true"]') &&
            !isRuleIgnoredOnElement(element, "side-tab-border")
        ) {
            const lw = parseFloat(style.borderLeftWidth) || 0;
            const tw = parseFloat(style.borderTopWidth) || 0;
            const rw = parseFloat(style.borderRightWidth) || 0;
            const bw = parseFloat(style.borderBottomWidth) || 0;
            const lRgba = parseRgba(style.borderLeftColor);
            if (lw >= 3 && style.borderLeftStyle !== "none" && tw <= 1.5 && rw <= 1.5 && bw <= 1.5 && lRgba && lRgba[3] >= 0.4) {
                warnings.push({
                    kind: "side-tab-border",
                    element: describeElement(element),
                    selector: buildCssSelector(element),
                    box: boxOf(rect),
                    message: `Thick side-tab left border (${Math.round(lw)}px) detected; separate with whitespace or tonal surface instead`,
                });
            }
        }

        // nested-card-borders: bordered card inside another bordered card
        if (!reportedNestedCards.has(element) && !isRuleIgnoredOnElement(element, "nested-card-borders") && isCardLike(element)) {
            let ancestor = element.parentElement;
            while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
                if (!isRuleIgnoredOnElement(ancestor, "nested-card-borders") && isCardLike(ancestor)) {
                    reportedNestedCards.add(element);
                    warnings.push({
                        kind: "nested-card-borders",
                        element: describeElement(element),
                        selector: buildCssSelector(element),
                        box: boxOf(rect),
                        message: `Bordered container nested inside bordered ${describeElement(ancestor)}; flatten the inner layer with tonal fill or whitespace`,
                    });
                    break;
                }
                ancestor = ancestor.parentElement;
            }
        }

        // micro-text-floor: visible readable text under 11px outside code/svg/sub/sup
        if (
            directText.length >= 3 &&
            !element.closest("code, pre, kbd, samp, svg, script, style, sub, sup") &&
            !isRuleIgnoredOnElement(element, "micro-text-floor")
        ) {
            const fs = parseFloat(style.fontSize);
            if (Number.isFinite(fs) && fs > 0 && fs < 11) {
                warnings.push({
                    kind: "micro-text-floor",
                    element: describeElement(element),
                    selector: buildCssSelector(element),
                    box: boxOf(rect),
                    message: `Text size ${fs.toFixed(1)}px is below the 11px legibility floor`,
                });
            }
        }
    }
}
