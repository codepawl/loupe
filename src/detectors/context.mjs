export function createInspectContext(evalOptions) {
    const styleCache = new WeakMap();
    const rectCache = new WeakMap();
    const visibilityCache = new WeakMap();
    const overlayCache = new WeakMap();
    const descriptionCache = new WeakMap();
    const selectorCache = new WeakMap();
    const sourceCache = new WeakMap();
    const floatingLayerCache = new WeakMap();

    const getStyle = (element) => {
        if (!styleCache.has(element)) {
            styleCache.set(element, getComputedStyle(element));
        }
        return styleCache.get(element);
    };

    const getRect = (element) => {
        if (!rectCache.has(element)) {
            rectCache.set(element, element.getBoundingClientRect());
        }
        return rectCache.get(element);
    };

    const isVisible = (element) => {
        if (visibilityCache.has(element)) {
            return visibilityCache.get(element);
        }
        let visible = false;
        let inClosedDetails = false;
        for (
            let closedDetails = element.parentElement?.closest("details:not([open])");
            closedDetails;
            closedDetails = closedDetails.parentElement?.closest("details:not([open])")
        ) {
            const directSummary = closedDetails.querySelector(":scope > summary");
            if (!(directSummary && (directSummary === element || directSummary.contains(element)))) {
                inClosedDetails = true;
                break;
            }
        }
        if (!inClosedDetails && !element.closest('[hidden], [hidden="until-found"], [aria-hidden="true"]')) {
            const style = getStyle(element);
            if (style.display !== "none" && style.visibility !== "hidden" && parseFloat(style.opacity) !== 0) {
                const box = getRect(element);
                visible = box.width > 1 && box.height > 1;
            }
        }
        visibilityCache.set(element, visible);
        return visible;
    };

    const isClippedByAncestor = (element, pointX, pointY) => {
        for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
            const style = getStyle(ancestor);
            if (style.overflowX !== "visible" || style.overflowY !== "visible") {
                const box = getRect(ancestor);
                if (pointX < box.left || pointX > box.right || pointY < box.top || pointY > box.bottom) {
                    return true;
                }
            }
        }
        return false;
    };

    const isScrolledOutsideScrollContainer = (element, box) => {
        for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
            const style = getStyle(ancestor);
            const scrolls = /auto|scroll/.test(style.overflowX + style.overflowY);
            if (scrolls && (ancestor.scrollHeight > ancestor.clientHeight + 2 || ancestor.scrollWidth > ancestor.clientWidth + 2)) {
                const ancestorBox = getRect(ancestor);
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

    const readNormalizedLabel = (element) => {
        const ariaLabel = element.getAttribute("aria-label") || "";
        if (ariaLabel.trim()) {
            return ariaLabel.trim().replace(/\s+/g, " ");
        }
        const titleText = element.getAttribute("title") || "";
        if (titleText.trim()) {
            return titleText.trim().replace(/\s+/g, " ");
        }
        const rawText = typeof element.innerText === "string" && element.innerText.trim()
            ? element.innerText
            : element.textContent || "";
        return rawText.trim().replace(/\s+/g, " ");
    };

    const describeElement = (element) => {
        if (descriptionCache.has(element)) {
            return descriptionCache.get(element);
        }
        const idPart = element.id ? `#${element.id}` : "";
        const classPart = [...element.classList].slice(0, 2).join(".");
        const label = readNormalizedLabel(element).slice(0, 40);
        const description = `${element.tagName.toLowerCase()}${idPart}${classPart ? "." + classPart : ""}${label ? ` "${label}"` : ""}`;
        descriptionCache.set(element, description);
        return description;
    };

    const buildCssSelector = (element) => {
        if (!element || element.nodeType !== 1) {
            return "";
        }
        if (selectorCache.has(element)) {
            return selectorCache.get(element);
        }
        const escapeIdent = (value) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value.replace(/[^a-zA-Z0-9_-]/g, "\\$&"));
        const parts = [];
        let current = element;
        for (let depth = 0; current && current.nodeType === 1 && current !== document.body && depth < 4; depth += 1) {
            if (current.id) {
                parts.unshift(`#${escapeIdent(current.id)}`);
                break;
            }
            const tag = current.tagName.toLowerCase();
            const classes = [...current.classList]
                .filter((name) => name && !name.includes(":") && !name.includes("/"))
                .slice(0, 2)
                .map(escapeIdent);
            let segment = tag + (classes.length > 0 ? `.${classes.join(".")}` : "");
            const ariaLabel = (current.getAttribute("aria-label") || "").trim();
            if (depth === 0 && ariaLabel && ariaLabel.length <= 32) {
                segment += `[aria-label="${ariaLabel.replace(/"/g, '\\"')}"]`;
            } else if (current.parentElement) {
                const sameTagSiblings = [...current.parentElement.children].filter((sibling) => sibling.tagName === current.tagName);
                if (sameTagSiblings.length > 1) {
                    segment += `:nth-of-type(${sameTagSiblings.indexOf(current) + 1})`;
                }
            }
            parts.unshift(segment);
            if (current.matches("header, nav, main, aside, footer, section, article, form") && depth > 0) {
                break;
            }
            current = current.parentElement;
        }
        const selector = parts.join(" > ");
        selectorCache.set(element, selector);
        return selector;
    };

    const descriptionToSelector = new Map();
    const descriptionToSource = new Map();

    const normalizeSourceLocation = (rawFile, rawLine) => {
        if (!rawFile || typeof rawFile !== "string") {
            return "";
        }
        let cleaned = rawFile.trim();
        if (!cleaned) {
            return "";
        }
        cleaned = cleaned.replace(/^https?:\/\/[^/]+/i, "");
        cleaned = cleaned.replace(/^file:\/\/\//i, "");
        cleaned = cleaned.replace(/^\/@fs\//i, "/");
        cleaned = cleaned.split("?")[0].split("#")[0];
        let embeddedLine = "";
        const lineSuffix = /:(\d+)(?::\d+)?$/.exec(cleaned);
        if (lineSuffix) {
            embeddedLine = lineSuffix[1];
            cleaned = cleaned.slice(0, lineSuffix.index);
        }
        cleaned = cleaned.replace(/\\/g, "/");
        if (!cleaned || cleaned.includes("node_modules/")) {
            return "";
        }
        const srcMarker = /(?:^|\/)(src\/.+)$/i.exec(cleaned);
        const rootMarker = srcMarker || /(?:^|\/)((?:app|pages|components|lib)\/.+)$/i.exec(cleaned);
        if (rootMarker) {
            cleaned = rootMarker[1];
        } else {
            const segments = cleaned.split("/").filter(Boolean);
            if (segments.length > 2) {
                cleaned = segments.slice(-2).join("/");
            } else {
                cleaned = segments.join("/");
            }
        }
        if (!cleaned) {
            return "";
        }
        const lineNumber = rawLine !== undefined && rawLine !== null && String(rawLine).trim() !== ""
            ? String(rawLine).trim().split(":")[0]
            : embeddedLine;
        return lineNumber && /^\d+$/.test(lineNumber) ? `${cleaned}:${lineNumber}` : cleaned;
    };

    const extractReactDebugSource = (node) => {
        try {
            const ownKeys = Object.getOwnPropertyNames(node);
            const fiberKey = ownKeys.find(
                (key) => key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$")
            );
            if (!fiberKey) {
                return "";
            }
            let fiber = node[fiberKey];
            for (let hop = 0; fiber && hop < 8; hop += 1) {
                const source = fiber._debugSource || fiber._debugOwner?._debugSource;
                if (source?.fileName) {
                    const normalized = normalizeSourceLocation(source.fileName, source.lineNumber);
                    if (normalized) {
                        return normalized;
                    }
                }
                const debugStack = fiber._debugStack;
                if (debugStack && typeof debugStack.stack === "string") {
                    const lines = debugStack.stack.split("\n");
                    for (const line of lines) {
                        if (/node_modules|react-dom|react\.development|react\.production/i.test(line)) {
                            continue;
                        }
                        const frameMatch = /(?:\(|at\s+)((?:https?:\/\/|file:\/\/\/|\/|[A-Za-z]:\\)[^()\s?]+?\.[a-zA-Z0-9]+)(?:\?[^:\s)]*)?:(\d+)(?::\d+)?\)?/.exec(line);
                        if (frameMatch) {
                            const normalized = normalizeSourceLocation(frameMatch[1], frameMatch[2]);
                            if (normalized) {
                                return normalized;
                            }
                        }
                    }
                }
                fiber = fiber.return;
            }
        } catch {
            return "";
        }
        return "";
    };

    const resolveSourceLocation = (element) => {
        if (!element || element.nodeType !== 1) {
            return "";
        }
        if (sourceCache.has(element)) {
            return sourceCache.get(element);
        }
        let resolved = "";
        try {
            let current = element;
            for (let depth = 0; current && current.nodeType === 1 && current !== document.body && depth < 6; depth += 1) {
                const astroFile = current.getAttribute("data-astro-source-file");
                if (astroFile) {
                    resolved = normalizeSourceLocation(astroFile, current.getAttribute("data-astro-source-loc"));
                    if (resolved) {
                        break;
                    }
                }
                for (const attrName of ["data-source-loc", "data-loc", "data-source", "data-vite-dev-id"]) {
                    const attrValue = current.getAttribute(attrName);
                    if (attrValue) {
                        resolved = normalizeSourceLocation(attrValue, null);
                        if (resolved) {
                            break;
                        }
                    }
                }
                if (resolved) {
                    break;
                }
                const dataFile = current.getAttribute("data-file");
                if (dataFile) {
                    resolved = normalizeSourceLocation(dataFile, current.getAttribute("data-line"));
                    if (resolved) {
                        break;
                    }
                }
                const svelteLoc = current.__svelte_meta?.loc;
                if (svelteLoc?.file) {
                    const line = typeof svelteLoc.line === "number" ? svelteLoc.line + 1 : svelteLoc.line;
                    resolved = normalizeSourceLocation(svelteLoc.file, line);
                    if (resolved) {
                        break;
                    }
                }
                const reactSource = extractReactDebugSource(current);
                if (reactSource) {
                    resolved = reactSource;
                    break;
                }
                let vueComponent = current.__vueParentComponent;
                for (let hop = 0; vueComponent && hop < 4; hop += 1) {
                    const vueFile = vueComponent.type?.__file;
                    if (vueFile) {
                        resolved = normalizeSourceLocation(vueFile, null);
                        if (resolved) {
                            break;
                        }
                    }
                    vueComponent = vueComponent.parent;
                }
                if (resolved) {
                    break;
                }
                current = current.parentElement;
            }
        } catch {
            resolved = "";
        }
        sourceCache.set(element, resolved);
        return resolved;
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
        const style = getStyle(element);
        return style.clip === "rect(0px, 0px, 0px, 0px)" || style.clipPath === "inset(50%)";
    };

    const isFixedOrStickyOverlay = (element) => {
        if (overlayCache.has(element)) {
            return overlayCache.get(element);
        }
        let result = false;
        if (element && element !== document.body) {
            const position = getStyle(element).position;
            if (position === "fixed" || position === "sticky") {
                result = true;
            } else if (element.parentElement) {
                result = isFixedOrStickyOverlay(element.parentElement);
            }
        }
        overlayCache.set(element, result);
        return result;
    };

    const isClearColor = (color) =>
        !color || color === "transparent" || /(,\s*0\)|\/\s*0\))$/.test(color);

    const parseRgba = (colorString) => {
        if (!colorString || colorString === "transparent") {
            return [0, 0, 0, 0];
        }
        const match = /^rgba?\(([^)]+)\)$/i.exec(colorString.trim());
        if (!match) {
            return null;
        }
        const parts = match[1].replace("/", " ").split(/[\s,]+/).filter(Boolean).map(Number);
        if (parts.length < 3 || parts.some((value) => !Number.isFinite(value))) {
            return null;
        }
        const alpha = parts.length >= 4 ? Math.max(0, Math.min(1, parts[3])) : 1;
        return [parts[0], parts[1], parts[2], alpha];
    };

    const relativeLuminance = (rgb) => {
        const channels = rgb.slice(0, 3).map((value) => {
            const normalized = value / 255;
            return normalized <= 0.04045 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };

    const contrastRatio = (foregroundRgb, backgroundRgb) => {
        const lumA = relativeLuminance(foregroundRgb);
        const lumB = relativeLuminance(backgroundRgb);
        return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
    };

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const isFullscreenBackdrop = (element) => {
        const style = getStyle(element);
        if (style.position !== "fixed") {
            return false;
        }
        const rect = getRect(element);
        return rect.width >= viewportWidth * 0.9 && rect.height >= viewportHeight * 0.9;
    };

    const getFloatingLayer = (element) => {
        if (!element || element === document.body || element === document.documentElement) {
            return null;
        }
        if (floatingLayerCache.has(element)) {
            return floatingLayerCache.get(element);
        }
        let layer = null;
        if (element.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"], [role="listbox"], [popover]:popover-open')) {
            layer = element;
        } else {
            const style = getStyle(element);
            if (
                (style.position === "fixed" || style.position === "absolute") &&
                !element.matches("header, nav, footer, aside") &&
                !isFullscreenBackdrop(element)
            ) {
                const rect = getRect(element);
                const hasSurfaceStyle =
                    !isClearColor(style.backgroundColor) ||
                    style.boxShadow !== "none" ||
                    parseFloat(style.borderTopWidth) > 0 ||
                    parseFloat(style.borderBottomWidth) > 0;
                const isDropdownContext =
                    style.zIndex !== "auto" ||
                    Boolean(element.closest('details[open], [data-state="open"], header, nav'));
                const isOverlaySize = rect.width >= 100 && rect.height >= 50;
                const notFullWidthFixedBar = !(
                    style.position === "fixed" &&
                    rect.width >= viewportWidth * 0.85 &&
                    rect.height <= 140 &&
                    (rect.top <= 180 || rect.bottom >= viewportHeight - 180)
                );
                if (hasSurfaceStyle && isDropdownContext && isOverlaySize && notFullWidthFixedBar) {
                    layer = element;
                }
            }
        }
        if (!layer) {
            layer = getFloatingLayer(element.parentElement);
        }
        floatingLayerCache.set(element, layer);
        return layer;
    };

    const getTightTextRect = (element) => {
        let left = Infinity;
        let top = Infinity;
        let right = -Infinity;
        let bottom = -Infinity;
        let found = false;
        const range = document.createRange();
        for (const node of element.childNodes) {
            if (node.nodeType !== 3 || !node.textContent || !node.textContent.trim()) {
                continue;
            }
            range.selectNodeContents(node);
            const rect = range.getBoundingClientRect();
            if (rect.width <= 1 || rect.height <= 1) {
                continue;
            }
            found = true;
            left = Math.min(left, rect.left);
            top = Math.min(top, rect.top);
            right = Math.max(right, rect.right);
            bottom = Math.max(bottom, rect.bottom);
        }
        if (!found) {
            return null;
        }
        return { left, top, right, bottom, width: right - left, height: bottom - top };
    };

    const countTextLines = (element) => {
        const lineTops = [];
        const range = document.createRange();
        for (const node of element.childNodes) {
            if (node.nodeType !== 3 || !node.textContent || !node.textContent.trim()) {
                continue;
            }
            range.selectNodeContents(node);
            for (const rect of range.getClientRects()) {
                if (rect.width <= 1 || rect.height <= 1) {
                    continue;
                }
                if (!lineTops.some((existingTop) => Math.abs(existingTop - rect.top) <= 6)) {
                    lineTops.push(rect.top);
                }
            }
        }
        return lineTops.length;
    };

    const compositeEffectiveBackground = (element) => {
        const layers = [];
        let hasGradientOrImage = false;
        for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
            const style = getStyle(node);
            if (style.backgroundImage && style.backgroundImage !== "none") {
                hasGradientOrImage = true;
                break;
            }
            const rgba = parseRgba(style.backgroundColor);
            if (rgba && rgba[3] > 0) {
                layers.push(rgba);
                if (rgba[3] >= 0.99) {
                    break;
                }
            }
        }
        if (hasGradientOrImage) {
            return null;
        }
        let composited = [255, 255, 255];
        for (let index = layers.length - 1; index >= 0; index -= 1) {
            const [r, g, b, alpha] = layers[index];
            composited = [
                r * alpha + composited[0] * (1 - alpha),
                g * alpha + composited[1] * (1 - alpha),
                b * alpha + composited[2] * (1 - alpha),
            ];
        }
        return composited;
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
    const interactive = allElements.filter(
        (element) =>
            element.matches('button, [role="button"], [role="tab"], input:not([type="hidden"]), select, textarea, a[href]') &&
            !isFullscreenBackdrop(element)
    );

    const findings = [];
    const warnings = [];
    const highlightBoxes = [];

    const pageScrollWidth = Math.round(document.documentElement.scrollWidth);
    const pageScrollHeight = Math.round(document.documentElement.scrollHeight);
    const pageScrollsVertically = pageScrollHeight > viewportHeight + 20;

    const interactiveBoxes = interactive.map((element) => ({
        element,
        box: getRect(element),
        isOverlay: isFixedOrStickyOverlay(element),
        floatingLayer: getFloatingLayer(element),
    }));

    const metricsState = { coveredHeight: 0, chromeRatio: 0, pillCount: 0 };

    const isRuleIgnoredOnElement = (element, kind) => {
        if (!element || typeof element.closest !== "function" || !kind) {
            return false;
        }
        let current = element;
        while (current && typeof current.closest === "function") {
            const carrier = current.closest("[data-loupe-ignore]");
            if (!carrier) {
                break;
            }
            const tokens = (carrier.getAttribute("data-loupe-ignore") || "")
                .split(/[\s,]+/)
                .map((token) => token.trim().toLowerCase())
                .filter(Boolean);
            if (tokens.includes("*") || tokens.includes("all") || tokens.includes(String(kind).toLowerCase())) {
                return true;
            }
            current = carrier.parentElement;
        }
        return false;
    };

    const finalize = () => {
        const { coveredHeight, chromeRatio, pillCount } = metricsState;
    const descriptionToElement = new Map();

    const enrichWithLocation = (entry) => {
        const targetKey = entry.first || entry.element || "";
        const next = { ...entry };
        if (!next.selector && targetKey && descriptionToSelector.has(targetKey)) {
            next.selector = descriptionToSelector.get(targetKey);
        }
        if (!next.source && targetKey && descriptionToSource.has(targetKey)) {
            next.source = descriptionToSource.get(targetKey);
        }
        return next;
    };

    const attachSelectorMap = () => {
        for (const element of allElements) {
            const desc = describeElement(element);
            if (!descriptionToElement.has(desc)) {
                descriptionToElement.set(desc, element);
            }
            if (!descriptionToSelector.has(desc)) {
                descriptionToSelector.set(desc, buildCssSelector(element));
            }
            if (!descriptionToSource.has(desc)) {
                const sourceLocation = resolveSourceLocation(element);
                if (sourceLocation) {
                    descriptionToSource.set(desc, sourceLocation);
                }
            }
        }
    };
    if (findings.length > 0 || warnings.length > 0) {
        attachSelectorMap();
    }
    const filterInlineIgnored = (items) =>
        items.filter((entry) => {
            const targetKey = entry.first || entry.element || "";
            const targetElement = targetKey ? descriptionToElement.get(targetKey) : null;
            if (targetElement && isRuleIgnoredOnElement(targetElement, entry.kind)) {
                return false;
            }
            return true;
        });
    const visibleFindings = filterInlineIgnored(findings);
    const visibleWarnings = filterInlineIgnored(warnings);
    const enrichedFindings = visibleFindings.slice(0, 30).map((entry) => enrichWithLocation(entry));
    const enrichedWarnings = visibleWarnings.slice(0, 20).map((entry) => enrichWithLocation(entry));

    const buttonCount = interactive.filter((element) => element.matches('button, [role="button"], [role="tab"]')).length;
    const linkCount = interactive.filter((element) => element.matches("a[href]")).length;
    const textWords = (document.body?.innerText || "").trim().split(/\s+/).filter(Boolean).length;
    const mainElement = document.querySelector('main, [role="main"]');
    let mainVisible = false;
    let mainWidth = 0;
    if (mainElement) {
        mainVisible = isVisible(mainElement);
        if (mainVisible) {
            mainWidth = Math.round(getRect(mainElement).width);
        }
    }
    const otherPaneVisible = [...document.querySelectorAll('aside, nav, [role="complementary"]')].some((pane) => {
        if (mainElement && mainElement.contains(pane)) {
            return false;
        }
        if (!isVisible(pane)) {
            return false;
        }
        const rect = getRect(pane);
        return rect.width >= 100 && rect.height >= 160;
    });
    const metrics = {
        interactiveCount: interactive.length,
        buttonCount,
        linkCount,
        pillCount,
        chromeHeightPx: Math.round(coveredHeight),
        chromeRatio: Number(chromeRatio.toFixed(4)),
        domElements: allElements.length,
        textWords,
        mainPane: {
            present: Boolean(mainElement),
            visible: mainVisible,
            width: mainWidth,
            otherPaneVisible,
        },
    };

    return {
        interactiveCount: interactive.length,
        metrics,
        findings: enrichedFindings,
        findingsTotal: visibleFindings.length,
        warnings: enrichedWarnings,
        warningsTotal: visibleWarnings.length,
        highlightBoxes: highlightBoxes.slice(0, 20),
    };
    };

    return {
        evalOptions,
        getStyle,
        getRect,
        isVisible,
        isClippedByAncestor,
        isScrolledOutsideScrollContainer,
        readNormalizedLabel,
        describeElement,
        buildCssSelector,
        isRuleIgnoredOnElement,
        resolveSourceLocation,
        boxOf,
        isFixedOrStickyOverlay,
        isClearColor,
        parseRgba,
        relativeLuminance,
        contrastRatio,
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
        interactive,
        interactiveBoxes,
        findings,
        warnings,
        highlightBoxes,
        pageScrollWidth,
        pageScrollHeight,
        pageScrollsVertically,
        metricsState,
        finalize,
    };
}
