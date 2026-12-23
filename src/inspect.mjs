export async function inspectPageState(page, inspectOptions = {}) {
    return page.evaluate((evalOptions) => {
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
            if (!element.closest('[hidden], [hidden="until-found"], [aria-hidden="true"]')) {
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
        if (pageScrollWidth > viewportWidth + 2) {
            findings.push({
                kind: "horizontal-overflow",
                message: `Page overflows horizontally: scrollWidth ${pageScrollWidth}px > viewport ${viewportWidth}px`,
            });
        }

        const interactiveBoxes = interactive.map((element) => ({
            element,
            box: getRect(element),
            isOverlay: isFixedOrStickyOverlay(element),
            floatingLayer: getFloatingLayer(element),
        }));
        const seenOverlapPairs = new Set();
        const seenOverlapElements = new Set();
        for (let firstIndex = 0; firstIndex < interactiveBoxes.length; firstIndex += 1) {
            for (let secondIndex = firstIndex + 1; secondIndex < interactiveBoxes.length; secondIndex += 1) {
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
        const headingTextNodes = allElements.filter((element) => element.matches("h1, h2, h3, p"));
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
                highlightBoxes.push({ label: "IMG", ...boxOf(getRect(image)) });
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
                highlightBoxes.push({ label: "NO-LABEL", ...boxOf(getRect(element)) });
            }
        }

        for (const element of allElements) {
            if (element.matches("input, textarea, select")) {
                continue;
            }
            const style = getStyle(element);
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
                const isInlineTextLink =
                    item.element.matches("a[href]") &&
                    readNormalizedLabel(item.element).length >= 2 &&
                    item.box.width >= 20 &&
                    item.box.height >= 14 &&
                    isClearColor(getStyle(item.element).backgroundColor) &&
                    parseFloat(getStyle(item.element).borderTopWidth) === 0;
                if (!isInlineTextLink) {
                    warnings.push({
                        kind: "tiny-target",
                        element: describeElement(item.element),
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
        const rowContainers = allElements.filter((element) => {
            if (element.matches(barSelector)) {
                return true;
            }
            if (element.closest(barSelector)) {
                return false;
            }
            const style = getStyle(element);
            return (style.display === "flex" || style.display === "inline-flex") && style.flexDirection.startsWith("row");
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
        for (const container of allElements) {
            const containerStyle = getStyle(container);
            const isFlex = containerStyle.display === "flex" || containerStyle.display === "inline-flex";
            const isRow = containerStyle.flexDirection.startsWith("row");
            const isWrap = containerStyle.flexWrap === "wrap" || containerStyle.flexWrap === "wrap-reverse";
            if (!isFlex || !isRow || !isWrap) {
                continue;
            }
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
        const floatingOverlays = allElements.filter((element) => {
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
        const menuContainers = allElements.filter((element) => {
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

        const headerSelector = 'header, [role="banner"], [role="toolbar"]';
        const headerBackControl = allElements.find((element) => {
            if (!element.matches('button, a, [role="button"]') || !element.closest(headerSelector)) {
                return false;
            }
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

        for (const container of allElements) {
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
            if (!element.matches("h1, h2, h3, h4, p, span, a, button, label, li, dt, dd")) {
                continue;
            }
            if (isFixedOrStickyOverlay(element)) {
                continue;
            }
            const tightRect = getTightTextRect(element);
            if (!tightRect) {
                continue;
            }
            if (tightRect.right < 0 || tightRect.left > viewportWidth || tightRect.bottom < 0 || tightRect.top > viewportHeight) {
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
                if (first.element.contains(second.element) || second.element.contains(first.element)) {
                    continue;
                }
                if (first.floatingLayer !== second.floatingLayer) {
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
                if (centerX < 0 || centerX > viewportWidth || centerY < 0 || centerY > viewportHeight) {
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
        const horizontalBars = allElements.filter((element) =>
            element.matches('header, nav, [role="toolbar"], [role="menubar"], [role="tablist"]')
        );
        const reportedWrapControls = new WeakSet();
        for (const bar of horizontalBars) {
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

        // contrast-check: WCAG 2.0 text contrast against composited background color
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
        for (const container of allElements) {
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
            const parentBg = container.parentElement ? compositeEffectiveBackground(container.parentElement) : null;
            const ownBg = parseRgba(containerStyle.backgroundColor);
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

        // asymmetric-sibling-alignment: full-width peer controls in a column drifting 2..8px in left/right/width
        const columnContainers = allElements.filter((element) => {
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
        const enrichedFindings = findings.slice(0, 30).map((entry) => enrichWithLocation(entry));
        const enrichedWarnings = warnings.slice(0, 20).map((entry) => enrichWithLocation(entry));

        const buttonCount = interactive.filter((element) => element.matches('button, [role="button"], [role="tab"]')).length;
        const linkCount = interactive.filter((element) => element.matches("a[href]")).length;
        const textWords = (document.body?.innerText || "").trim().split(/\s+/).filter(Boolean).length;
        const metrics = {
            interactiveCount: interactive.length,
            buttonCount,
            linkCount,
            pillCount,
            chromeHeightPx: Math.round(coveredHeight),
            chromeRatio: Number(chromeRatio.toFixed(4)),
            domElements: allElements.length,
            textWords,
        };

        return {
            interactiveCount: interactive.length,
            metrics,
            findings: enrichedFindings,
            findingsTotal: findings.length,
            warnings: enrichedWarnings,
            warningsTotal: warnings.length,
            highlightBoxes: highlightBoxes.slice(0, 20),
        };
    }, { slopCopy: Boolean(inspectOptions.slopCopy) });
}
