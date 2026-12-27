export function createFocusProbe() {
    const initialX = window.scrollX;
    const initialY = window.scrollY;
    if (document.activeElement && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
    }
    const visitedNodes = new WeakSet();
    // Use the same interaction scope as the layout checks. Background
    // controls may still receive Tab on an incorrectly trapped ARIA dialog.
    const currentModal = () => [...document.querySelectorAll('dialog:modal, [aria-modal="true"]')]
        .filter(node => !node.closest('[hidden], [aria-hidden="true"]') && node.checkVisibility?.({
            checkOpacity: true, checkVisibilityCSS: true,
        })).at(-1);
    const inspectActive = async () => {
        const active = document.activeElement;
        // Track actual nodes. Identical button labels need separate checks.
        if (!active || active === document.body || active === document.documentElement) {
            return { skip: true, reason: "body" };
        }
        if (visitedNodes.has(active)) return { skip: true, repeated: true };
        visitedNodes.add(active);
        const modal = currentModal();
        if (modal && !modal.contains(active)) return { skip: true };
        if (active.matches('.skip-link, .sr-only, .visually-hidden, [class*="skip-link"], [class*="sr-only"]')) {
            return { skip: true, reason: "sr-only" };
        }
        const rect = active.getBoundingClientRect();
        if (rect.width <= 1 || rect.height <= 1) {
            return { skip: true, reason: "hidden" };
        }
        const styleCheck = getComputedStyle(active);
        if (styleCheck.display === "none" || styleCheck.visibility === "hidden" || parseFloat(styleCheck.opacity) === 0) {
            return { skip: true, reason: "invisible" };
        }
        if (active.matches("input, textarea, select") && styleCheck.outlineStyle !== "none") {
            return { skip: false, ok: true };
        }

        const buildKey = (element) => {
            const idPart = element.id ? `#${element.id}` : "";
            const classPart = [...element.classList].slice(0, 2).join(".");
            const label = (element.getAttribute("aria-label") || element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
            return `${element.tagName.toLowerCase()}${idPart}${classPart ? "." + classPart : ""}${label ? ` "${label}"` : ""}`;
        };

        const buildSelector = (element) => {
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
            return parts.join(" > ");
        };

        const normalizeSourceLocation = (rawFile, rawLine) => {
            if (!rawFile || typeof rawFile !== "string") {
                return "";
            }
            let cleaned = rawFile.trim();
            if (!cleaned) {
                return "";
            }
            cleaned = cleaned.replace(/^https?:\/\/[^/]+/i, "").replace(/^file:\/\/\//i, "").replace(/^\/@fs\//i, "/").split("?")[0].split("#")[0];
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
                cleaned = segments.length > 2 ? segments.slice(-2).join("/") : segments.join("/");
            }
            const lineNumber = rawLine !== undefined && rawLine !== null && String(rawLine).trim() !== ""
                ? String(rawLine).trim().split(":")[0]
                : embeddedLine;
            return cleaned ? (lineNumber && /^\d+$/.test(lineNumber) ? `${cleaned}:${lineNumber}` : cleaned) : "";
        };

        const resolveSourceLocation = (element) => {
            try {
                let current = element;
                for (let depth = 0; current && current.nodeType === 1 && current !== document.body && depth < 6; depth += 1) {
                    const astroFile = current.getAttribute("data-astro-source-file");
                    if (astroFile) {
                        const resolved = normalizeSourceLocation(astroFile, current.getAttribute("data-astro-source-loc"));
                        if (resolved) {
                            return resolved;
                        }
                    }
                    for (const attrName of ["data-source-loc", "data-loc", "data-source", "data-vite-dev-id"]) {
                        const attrValue = current.getAttribute(attrName);
                        if (attrValue) {
                            const resolved = normalizeSourceLocation(attrValue, null);
                            if (resolved) {
                                return resolved;
                            }
                        }
                    }
                    const dataFile = current.getAttribute("data-file");
                    if (dataFile) {
                        const resolved = normalizeSourceLocation(dataFile, current.getAttribute("data-line"));
                        if (resolved) {
                            return resolved;
                        }
                    }
                    const svelteLoc = current.__svelte_meta?.loc;
                    if (svelteLoc?.file) {
                        const line = typeof svelteLoc.line === "number" ? svelteLoc.line + 1 : svelteLoc.line;
                        const resolved = normalizeSourceLocation(svelteLoc.file, line);
                        if (resolved) {
                            return resolved;
                        }
                    }
                    const fiberKey = Object.getOwnPropertyNames(current).find(
                        (key) => key.startsWith("__reactFiber$") || key.startsWith("__reactInternalInstance$")
                    );
                    if (fiberKey) {
                        let fiber = current[fiberKey];
                        for (let hop = 0; fiber && hop < 8; hop += 1) {
                            const source = fiber._debugSource || fiber._debugOwner?._debugSource;
                            if (source?.fileName) {
                                const resolved = normalizeSourceLocation(source.fileName, source.lineNumber);
                                if (resolved) {
                                    return resolved;
                                }
                            }
                            fiber = fiber.return;
                        }
                    }
                    const vueFile = current.__vueParentComponent?.type?.__file;
                    if (vueFile) {
                        const resolved = normalizeSourceLocation(vueFile, null);
                        if (resolved) {
                            return resolved;
                        }
                    }
                    current = current.parentElement;
                }
            } catch {
                return "";
            }
            return "";
        };

        const pickProps = (style) => ({
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            outlineColor: style.outlineColor,
            boxShadow: style.boxShadow,
            borderTopColor: style.borderTopColor,
            borderRightColor: style.borderRightColor,
            borderBottomColor: style.borderBottomColor,
            borderLeftColor: style.borderLeftColor,
            borderTopWidth: style.borderTopWidth,
            borderRightWidth: style.borderRightWidth,
            borderBottomWidth: style.borderBottomWidth,
            borderLeftWidth: style.borderLeftWidth,
            backgroundColor: style.backgroundColor,
            color: style.color,
            textDecorationLine: style.textDecorationLine,
            opacity: style.opacity,
            transform: style.transform,
        });

        const pickPseudo = (element, pseudo) => {
            const style = getComputedStyle(element, pseudo);
            return {
                content: style.content,
                opacity: style.opacity,
                backgroundColor: style.backgroundColor,
                borderColor: style.borderTopColor,
                boxShadow: style.boxShadow,
                outlineStyle: style.outlineStyle,
                outlineWidth: style.outlineWidth,
                transform: style.transform,
            };
        };

        const snapshotAll = (element) => {
            const snapshot = {
                self: pickProps(getComputedStyle(element)),
                before: pickPseudo(element, "::before"),
                after: pickPseudo(element, "::after"),
                parent: element.parentElement ? pickProps(getComputedStyle(element.parentElement)) : null,
                child: element.firstElementChild ? pickProps(getComputedStyle(element.firstElementChild)) : null,
            };
            // A background tab may not produce a single frame during the probe.
            // Read the destination of native CSS transitions without seeking them.
            for (const [node,part] of [[element,"self"],[element.parentElement,"parent"],[element.firstElementChild,"child"]]) {
                if (!node) continue;
                for (const animation of node.getAnimations()) {
                    if (!(animation instanceof CSSTransition) || animation.playState==="paused") continue;
                    if (animation.effect?.getComputedTiming().endTime > 250) continue;
                    const pseudo = animation.effect?.pseudoElement;
                    const target = pseudo ? part === "self" && snapshot[pseudo.slice(2)] : snapshot[part];
                    if (!target) continue;
                    const end = animation.effect?.getKeyframes().at(-1);
                    if (!end) continue;
                    for (const key of Object.keys(target)) {
                        if (Object.hasOwn(end,key)) target[key] = String(end[key]);
                    }
                }
            }
            return snapshot;
        };

        const isClearColor = (color) =>
            !color || color === "transparent" || /(,\s*0\)|\/\s*0\))$/.test(color);

        const isOutlineSuppressed = (style) =>
            style.outlineStyle === "none" ||
            (parseFloat(style.outlineWidth) || 0) <= 0 ||
            isClearColor(style.outlineColor);

        const hasTransition = (element) => {
            const durations = (getComputedStyle(element).transitionDuration || "0s")
                .split(",")
                .map((part) => parseFloat(part) || 0);
            return durations.some((duration) => duration > 0);
        };

        const focusedSnapshot = isOutlineSuppressed(styleCheck) ? snapshotAll(active) : { self: styleCheck };

        const isObscuredByFixedChrome = (target, targetRect) => {
            if (
                targetRect.width < 8 ||
                targetRect.height < 8 ||
                targetRect.bottom <= 0 ||
                targetRect.top >= window.innerHeight ||
                targetRect.right <= 0 ||
                targetRect.left >= window.innerWidth
            ) {
                return null;
            }
            const vLeft = Math.max(0, targetRect.left);
            const vRight = Math.min(window.innerWidth, targetRect.right);
            const vTop = Math.max(0, targetRect.top);
            const vBottom = Math.min(window.innerHeight, targetRect.bottom);
            if (vRight - vLeft < 6 || vBottom - vTop < 6) {
                return null;
            }
            const points = [
                [vLeft + (vRight - vLeft) * 0.5, vTop + (vBottom - vTop) * 0.5],
                [vLeft + (vRight - vLeft) * 0.25, vTop + (vBottom - vTop) * 0.25],
                [vLeft + (vRight - vLeft) * 0.75, vTop + (vBottom - vTop) * 0.25],
                [vLeft + (vRight - vLeft) * 0.25, vTop + (vBottom - vTop) * 0.75],
                [vLeft + (vRight - vLeft) * 0.75, vTop + (vBottom - vTop) * 0.75],
            ];
            let coveringChrome = null;
            for (const [px, py] of points) {
                const hit = document.elementFromPoint(px, py);
                if (!hit || hit === target || target.contains(hit) || hit.contains(target)) {
                    return null;
                }
                let fixedAncestor = null;
                for (let node = hit; node && node !== document.body; node = node.parentElement) {
                    const pos = getComputedStyle(node).position;
                    if (pos === "fixed" || pos === "sticky") {
                        fixedAncestor = node;
                        break;
                    }
                }
                if (!fixedAncestor || fixedAncestor.contains(target)) {
                    return null;
                }
                if (
                    fixedAncestor.matches(
                        'dialog, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [popover]'
                    )
                ) {
                    return null;
                }
                if (!coveringChrome) {
                    coveringChrome = buildKey(fixedAncestor);
                }
            }
            return coveringChrome;
        };

        const obscuredBy = isObscuredByFixedChrome(active, rect);

        const outlineSuppressed = isOutlineSuppressed(focusedSnapshot.self);
        if (!outlineSuppressed) {
            if (!obscuredBy) return { skip: false, ok: true };
            return {
                skip: false, ok: true, obscuredBy,
                element: buildKey(active), selector: buildSelector(active), source: resolveSourceLocation(active),
                box: {
                    left: Math.round(rect.left), top: Math.round(rect.top),
                    width: Math.round(rect.width), height: Math.round(rect.height),
                },
            };
        }

        const scrollX = window.scrollX;
        const scrollY = window.scrollY;
        active.blur();
        let unfocusedSnapshot = snapshotAll(active);
        // At the instant of blur Chromium still paints the focused border.
        if (JSON.stringify(focusedSnapshot) === JSON.stringify(unfocusedSnapshot) && hasTransition(active)) {
            const transitions = active.getAnimations().filter(animation => animation instanceof CSSTransition);
            if (transitions.length) {
                await Promise.race([
                    Promise.allSettled(transitions.map(animation => animation.finished)),
                    new Promise(resolve => setTimeout(resolve, 120)),
                ]);
                unfocusedSnapshot = snapshotAll(active);
            }
        }
        active.focus({ preventScroll: true });
        if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
            window.scrollTo(scrollX, scrollY);
        }

        const changed = JSON.stringify(focusedSnapshot) !== JSON.stringify(unfocusedSnapshot);
        return {
            skip: false,
            element: buildKey(active),
            selector: buildSelector(active),
            source: resolveSourceLocation(active),
            box: {
                left: Math.round(rect.left),
                top: Math.round(rect.top),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
            },
            ok: changed,
            obscuredBy,
            outlineStyle: focusedSnapshot.self.outlineStyle,
            outlineWidth: focusedSnapshot.self.outlineWidth,
        };
    };
    // Re-read the live set after focus handlers, including dynamically
    // added controls. Do not infer identity from possibly repeated text.
    const candidates = "a[href],area[href],button,input,select,textarea,summary,iframe,object,embed,audio[controls],video[controls],[tabindex],[contenteditable]";
    // Native Tab may scroll an inner list as well as the document.
    // Snapshot only ancestors of potential targets, once per scan.
    const parents = new Set();
    const scrollPositions = [];
    let targets = document.querySelectorAll(candidates);
    // Chromium remembers the previous Tab position even after blur. Start
    // repeated samples at the same document boundary, without scrolling.
    const root = document.documentElement;
    if (targets.length && !root.hasAttribute("tabindex") && !document.querySelector("dialog:modal, [tabindex]:not([tabindex='0'],[tabindex='-1'])")) {
        root.tabIndex = -1;
        try {
            root.focus({preventScroll:true});
            root.blur();
        } finally {
            root.removeAttribute("tabindex");
        }
    }
    for (const node of targets) {
        for (let parent = node.parentElement; parent && parent !== document.body && !parents.has(parent); parent = parent.parentElement) {
            parents.add(parent);
            if (parent.scrollHeight > parent.clientHeight || parent.scrollWidth > parent.clientWidth) {
                scrollPositions.push([parent, parent.scrollLeft, parent.scrollTop]);
            }
        }
    }
    // Keep membership only until a selector can change. Read visibility,
    // disabled state and geometry live after every native Tab.
    const invalidate = () => { targets = null; };
    const changes = new MutationObserver(invalidate);
    changes.observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["tabindex", "contenteditable", "href", "controls"],
    });
    const cleanup = () => {
        changes.disconnect();
        document.activeElement?.blur?.();
        for (const [element, left, top] of scrollPositions) {
            if (element.scrollLeft !== left || element.scrollTop !== top) {
                element.scrollTo({ left, top, behavior: "instant" });
            }
        }
        if (window.scrollX !== initialX || window.scrollY !== initialY) {
            window.scrollTo({ left: initialX, top: initialY, behavior: "instant" });
        }
    };
    const run = async (last) => {
        const result = await inspectActive();
        if (last) return { ...result, done: true };
        const modal = currentModal();
        if (!targets || changes.takeRecords().length) targets = document.querySelectorAll(candidates);
        for (const node of targets) {
            if (modal && !modal.contains(node)) continue;
            if (visitedNodes.has(node) || node.matches(":disabled, input[type=hidden]")) continue;
            if ((node.tabIndex >= 0 || node.isContentEditable) && node.getClientRects().length) return result;
        }
        result.done = true;
        return result;
    };
    return { run, cleanup };
}

const MAX_FOCUS_WARNINGS = 3;

export async function checkFocusVisibility(page, maxSamples = 6, prepared = null) {
    if (maxSamples <= 0) {
        return [];
    }
    const warnings = [];
    const obscuredFindings = [];
    let probeHandle;
    let done = false;
    try {
        if (!prepared) probeHandle = await page.evaluateHandle(createFocusProbe);
        const maxPresses = maxSamples + 4;
        let sampledCount = 0;
        for (let press = 0; !done && press < maxPresses && sampledCount < maxSamples && warnings.length < MAX_FOCUS_WARNINGS; press += 1) {
            await page.keyboard.press("Tab");
            const last = press + 1 === maxPresses;
            const probe = prepared
                ? await prepared.step(last)
                : await probeHandle.evaluate((probe, end) => probe.run(end), last);
            done = probe.done;
            if (probe.skip) {
                continue;
            }
            sampledCount += 1;
            if (!probe.ok) {
                const warning = {
                    kind: "focus-visible",
                    element: probe.element,
                    selector: probe.selector,
                    box: probe.box,
                    message: `No visible focus indicator on ${probe.element} when tabbed (outline: ${probe.outlineStyle} ${probe.outlineWidth}, no visual style change)`,
                };
                if (probe.source) {
                    warning.source = probe.source;
                }
                warnings.push(warning);
            }
            if (probe.obscuredBy) {
                const finding = {
                    kind: "focus-obscured",
                    element: probe.element,
                    selector: probe.selector,
                    box: probe.box,
                    message: `Focused control ${probe.element} is completely obscured by fixed/sticky ${probe.obscuredBy}`,
                };
                if (probe.source) {
                    finding.source = probe.source;
                }
                obscuredFindings.push(finding);
            }
        }
    } finally {
        if (prepared && !done) await prepared.cleanup().catch(() => {});
        if (probeHandle) {
            await probeHandle.evaluate(probe => probe.cleanup()).catch(() => {});
            await probeHandle.dispose().catch(() => {});
        }
    }

    warnings.obscuredFindings = obscuredFindings;
    return warnings;
}

export async function checkModalFocusTrap(page, triggerLabel) {
    const setup = await page.evaluate(() => {
        const isVisible = (element) => {
            if (!element || element.nodeType !== 1) {
                return false;
            }
            if (element.closest('[hidden], [hidden="until-found"], [aria-hidden="true"]')) {
                return false;
            }
            const style = getComputedStyle(element);
            if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
                return false;
            }
            const rect = element.getBoundingClientRect();
            return rect.width > 1 && rect.height > 1;
        };

        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const hasFullscreenBackdrop = [...document.querySelectorAll("body *")].some((element) => {
            if (!isVisible(element)) {
                return false;
            }
            const style = getComputedStyle(element);
            if (style.position !== "fixed") {
                return false;
            }
            const rect = element.getBoundingClientRect();
            return rect.width >= viewportWidth * 0.9 && rect.height >= viewportHeight * 0.9;
        });

        const modals = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')].filter(
            (element) => isVisible(element)
        );
        if (modals.length === 0) {
            return { shouldCheck: false };
        }
        const modal = modals[modals.length - 1];
        let isNativeModal = false;
        try {
            isNativeModal = modal.matches("dialog:modal");
        } catch {
            isNativeModal = false;
        }
        const isAriaModal = modal.getAttribute("aria-modal") === "true";
        const isTrueModal = isNativeModal || isAriaModal || hasFullscreenBackdrop;
        if (!isTrueModal) {
            return { shouldCheck: false };
        }

        const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
        const allFocusable = [...document.querySelectorAll(focusableSelector)].filter((element) => {
            if (!isVisible(element)) {
                return false;
            }
            if (element.tabIndex < 0) {
                return false;
            }
            return true;
        });
        const inside = allFocusable.filter((element) => modal.contains(element));
        const outside = allFocusable.filter((element) => !modal.contains(element));
        if (inside.length === 0 || outside.length === 0) {
            return { shouldCheck: false };
        }

        const rect = modal.getBoundingClientRect();
        const modalId = `loupe-modal-${Date.now()}`;
        modal.setAttribute("data-loupe-modal", modalId);

        const buildSelector = (element) => {
            const escapeIdent = (value) => (typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value.replace(/[^a-zA-Z0-9_-]/g, "\\$&"));
            if (element.id) {
                return `#${escapeIdent(element.id)}`;
            }
            const classes = [...element.classList].filter((name) => name && !name.includes(":") && !name.includes("/")).slice(0, 2).map(escapeIdent);
            return element.tagName.toLowerCase() + (classes.length > 0 ? `.${classes.join(".")}` : "");
        };

        const resolveSourceLocation = (element) => {
            try {
                let current = element;
                for (let depth = 0; current && current.nodeType === 1 && current !== document.body && depth < 6; depth += 1) {
                    const raw =
                        current.getAttribute("data-astro-source-file") ||
                        current.getAttribute("data-source-loc") ||
                        current.getAttribute("data-loc") ||
                        current.getAttribute("data-source") ||
                        current.getAttribute("data-file") ||
                        current.__svelte_meta?.loc?.file ||
                        current.__vueParentComponent?.type?.__file ||
                        "";
                    if (raw) {
                        const cleaned = String(raw)
                            .replace(/^https?:\/\/[^/]+/i, "")
                            .replace(/^file:\/\/\//i, "")
                            .replace(/^\/@fs\//i, "/")
                            .split("?")[0]
                            .split("#")[0]
                            .replace(/\\/g, "/");
                        const srcMarker = /(?:^|\/)(src\/.+)$/i.exec(cleaned);
                        const rootMarker = srcMarker || /(?:^|\/)((?:app|pages|components|lib)\/.+)$/i.exec(cleaned);
                        const shortPath = rootMarker ? rootMarker[1] : cleaned.split("/").filter(Boolean).slice(-2).join("/");
                        const lineAttr = current.getAttribute("data-astro-source-loc") || current.getAttribute("data-line") || "";
                        const svelteLine = typeof current.__svelte_meta?.loc?.line === "number" ? String(current.__svelte_meta.loc.line + 1) : "";
                        const line = lineAttr ? lineAttr.split(":")[0] : svelteLine;
                        if (shortPath && !shortPath.includes("node_modules/")) {
                            return line && /^\d+$/.test(line) && !/:\d+$/.test(shortPath) ? `${shortPath}:${line}` : shortPath;
                        }
                    }
                    current = current.parentElement;
                }
            } catch {
                return "";
            }
            return "";
        };

        return {
            shouldCheck: true,
            modalId,
            insideCount: inside.length,
            isNativeModal,
            selector: buildSelector(modal),
            source: resolveSourceLocation(modal),
            box: {
                left: Math.round(rect.left),
                top: Math.round(rect.top),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
            },
        };
    });

    if (!setup.shouldCheck) {
        return { findings: [], boxes: [] };
    }

    const findings = [];
    const boxes = [];
    try {
        if (setup.isNativeModal) {
            return { findings: [], boxes: [] };
        }
        const tabLimit = Math.min(setup.insideCount + 2, 12);
        for (let step = 0; step < tabLimit; step += 1) {
            await page.keyboard.press("Tab");
            const escaped = await page.evaluate((modalId) => {
                const modal = document.querySelector(`[data-loupe-modal="${modalId}"]`);
                const active = document.activeElement;
                if (!modal || !active || active === document.body || active === document.documentElement) {
                    return null;
                }
                if (modal.contains(active)) {
                    return null;
                }
                const idPart = active.id ? `#${active.id}` : "";
                const classPart = [...active.classList].slice(0, 2).join(".");
                const label = (active.getAttribute("aria-label") || active.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
                return `${active.tagName.toLowerCase()}${idPart}${classPart ? "." + classPart : ""}${label ? ` "${label}"` : ""}`;
            }, setup.modalId);
            if (escaped) {
                const finding = {
                    kind: "focus-trap",
                    element: setup.selector,
                    selector: setup.selector,
                    box: setup.box,
                    message: `Tab focus escaped modal opened by "${triggerLabel}" to ${escaped}`,
                };
                if (setup.source) {
                    finding.source = setup.source;
                }
                findings.push(finding);
                boxes.push({ label: "FOCUS-TRAP", ...setup.box });
                break;
            }
        }
    } finally {
        await page.evaluate((modalId) => {
            const modal = document.querySelector(`[data-loupe-modal="${modalId}"]`);
            if (modal) {
                modal.removeAttribute("data-loupe-modal");
            }
        }, setup.modalId).catch(() => {});
    }

    return { findings, boxes };
}
