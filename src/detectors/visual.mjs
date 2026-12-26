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

    // contrast-check: WCAG 2.0 text contrast against composited background color
    // plus apca-contrast (0.0.98G-4g) strictly on WCAG 2.0 blind spots (dark-mode reverse polarity & thin fonts)
    for (const element of allElements) {
        if (element.matches("input, textarea, select, option, script, style, svg")) {
            continue;
        }
        if (element.disabled || element.closest('[disabled], [aria-disabled="true"]')) {
            continue;
        }
        if (typeof element.getAnimations === "function" && element.getAnimations().some((animation) => animation.playState === "running")) {
            continue;
        }
        const directText = [...element.childNodes]
            .filter((node) => node.nodeType === 3)
            .map((node) => node.textContent.trim())
            .join(" ")
            .trim();
        if (directText.length < 3) {
            continue;
        }
        const tightRect = getTightTextRect(element);
        if (!tightRect || tightRect.bottom < 0 || tightRect.top > viewportHeight || tightRect.right < 0 || tightRect.left > viewportWidth) {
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
        const hitStack = document.elementsFromPoint(centerX, centerY);
        const overMedia = hitStack.some((node) => node.matches("img, video, canvas"));
        if (overMedia) {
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
            if (isReversePolarityDark || isThinFontGap) {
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
    for (const element of allElements) {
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
    for (const element of allElements) {
        if (!element.matches("span, small, div")) {
            continue;
        }
        if (element.querySelector("button, a, input, select, textarea, [role='button']")) {
            continue;
        }
        const rect = getRect(element);
        if (rect.height < 14 || rect.height > 32 || rect.width < 16 || rect.width > 160) {
            continue;
        }
        const label = readNormalizedLabel(element);
        if (label.length < 1 || label.length > 24) {
            continue;
        }
        const style = getStyle(element);
        const radius = parseFloat(style.borderTopLeftRadius) || 0;
        const hasDistinctSurface = !isClearColor(style.backgroundColor) || (parseFloat(style.borderTopWidth) >= 1 && !isClearColor(style.borderTopColor));
        if (!hasDistinctSurface || radius < 8) {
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
    const actionContainers = allElements.filter((element) => {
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
        if (reportedActionOverload.has(container)) {
            continue;
        }
        const directButtons = [...container.children].filter(
            (child) => child.matches('button, [role="button"]') && isVisible(child) && !child.disabled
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
        const rect = getRect(element);
        if (rect.bottom < 0 || rect.top > viewportHeight || rect.right < 0 || rect.left > viewportWidth) {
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
        ];
        const copyTagSelector = 'h1, h2, h3, h4, p, blockquote, figcaption, [role="heading"]';
        let slopWarningCount = 0;
        for (const element of document.querySelectorAll(copyTagSelector)) {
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
    for (const image of document.querySelectorAll("img")) {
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
    for (const control of allElements) {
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
    for (let firstIndex = 0; firstIndex < targetPool.length; firstIndex += 1) {
        const first = targetPool[firstIndex];
        const firstSmall = first.box.width < 24 || first.box.height < 24;
        for (let secondIndex = firstIndex + 1; secondIndex < targetPool.length; secondIndex += 1) {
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
            if (distance < 24) {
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
        if (!element.matches("section, article, div, aside, li")) {
            return false;
        }
        if (element.matches('header, nav, footer, dialog, [role="dialog"], [role="menu"], [role="listbox"]')) {
            return false;
        }
        if (getFloatingLayer(element) !== null) {
            return false;
        }
        const rect = getRect(element);
        if (rect.width < 160 || rect.height < 40 || rect.height >= viewportHeight * 0.9) {
            return false;
        }
        const style = getStyle(element);
        const radius = parseFloat(style.borderTopLeftRadius) || 0;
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

    // weak-hierarchy: inverted/flat H1, unreadable micro text (< 10px), or bad prose measure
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
    let microTextCount = 0;
    for (const element of allElements) {
        if (!element.matches("p, li, td, button, input, label")) {
            continue;
        }
        const directText = [...element.childNodes]
            .filter((node) => node.nodeType === 3)
            .map((node) => node.textContent.trim())
            .join(" ")
            .trim();
        if (directText.length < 6) {
            continue;
        }
        const fontSize = parseFloat(getStyle(element).fontSize) || 16;
        if (fontSize < 10 && microTextCount < 5) {
            microTextCount += 1;
            warnings.push({
                kind: "weak-hierarchy",
                element: describeElement(element),
                message: `Very small text size (${fontSize}px < 10px minimum readability)`,
            });
        }
        if (element.matches("p") && directText.length >= 140) {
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
    }

    // missing-alt-text: WCAG 1.1.1 loaded visible <img> missing alt attribute entirely
    for (const image of document.querySelectorAll("img")) {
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
    for (const linkElement of document.querySelectorAll('link[rel~="stylesheet"]')) {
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

    // unsized-media: visible above/near-the-fold non-inline-data raster <img> lacking intrinsic size/aspect-ratio reservation
    for (const img of allElements) {
        if (img.tagName !== "IMG") {
            continue;
        }
        const rawSrc = (img.getAttribute("src") || "").trim();
        if (!rawSrc || /^data:/i.test(rawSrc) || /\.svg(?:$|\?|#)/i.test(rawSrc)) {
            continue;
        }
        const rect = getRect(img);
        if (rect.width < 120 || rect.height < 80 || rect.top > viewportHeight * 1.5) {
            continue;
        }
        const hasHtmlWidth = img.hasAttribute("width") && Number(img.getAttribute("width")) > 0;
        const hasHtmlHeight = img.hasAttribute("height") && Number(img.getAttribute("height")) > 0;
        if (hasHtmlWidth && hasHtmlHeight) {
            continue;
        }
        const style = getStyle(img);
        if (style.aspectRatio && style.aspectRatio !== "auto") {
            continue;
        }
        if (style.position === "absolute" || style.position === "fixed") {
            continue;
        }
        const inlineHeight = img.style?.height && img.style.height !== "auto";
        const parent = img.parentElement;
        const parentStyle = parent ? getStyle(parent) : null;
        const parentHasAspect = Boolean(parentStyle && parentStyle.aspectRatio && parentStyle.aspectRatio !== "auto");
        const fitConstrained =
            (style.objectFit === "cover" || style.objectFit === "contain") &&
            ((img.style?.height && img.style.height !== "auto") ||
                Boolean(parentStyle && parentStyle.height && parentStyle.height !== "auto" && parentStyle.overflow !== "visible"));
        if (inlineHeight || parentHasAspect || fitConstrained) {
            continue;
        }
        warnings.push({
            kind: "unsized-media",
            element: describeElement(img),
            message: `Image ${describeElement(img)} (${Math.round(rect.width)}x${Math.round(rect.height)}px) lacks width/height attributes or CSS aspect-ratio, risking CLS`,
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
    const allRadios = document.querySelectorAll('input[type="radio"]');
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
    for (const element of allElements) {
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
}
