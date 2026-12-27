import { DANGEROUS_LABEL_PATTERN } from "./constants.mjs";
import { checkModalFocusTrap } from "./focus.mjs";

export function fingerprintsDiffer(before, after) {
    return (
        before.url !== after.url ||
        before.childCount !== after.childCount ||
        before.textLength !== after.textLength ||
        before.ariaStates !== after.ariaStates ||
        before.activeClasses !== after.activeClasses ||
        before.triggerGroupSignature !== after.triggerGroupSignature ||
        before.formValues !== after.formValues ||
        before.canvasHash !== after.canvasHash
    );
}

export async function detectStaticCanvases(page) {
    const initial = await page.evaluate(() => {
        const canvases = [...document.querySelectorAll("canvas")];
        if (canvases.length === 0) {
            return null;
        }
        const entries = [];
        canvases.forEach((canvas, index) => {
            if (canvas.closest('[hidden], [hidden="until-found"], [aria-hidden="true"]')) {
                return;
            }
            const style = getComputedStyle(canvas);
            if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
                return;
            }
            const rect = canvas.getBoundingClientRect();
            if (rect.width < 32 || rect.height < 32) {
                return;
            }
            let hash = "";
            try {
                const probe = document.createElement("canvas");
                probe.width = 16;
                probe.height = 16;
                const context = probe.getContext("2d");
                if (!context) {
                    return;
                }
                context.drawImage(canvas, 0, 0, 16, 16);
                const data = context.getImageData(0, 0, 16, 16).data;
                let value = 2166136261;
                for (let offset = 0; offset < data.length; offset += 4) {
                    value ^= data[offset];
                    value = Math.imul(value, 16777619);
                    value ^= data[offset + 1];
                    value = Math.imul(value, 16777619);
                    value ^= data[offset + 2];
                    value = Math.imul(value, 16777619);
                    value ^= data[offset + 3];
                    value = Math.imul(value, 16777619);
                }
                hash = (value >>> 0).toString(16);
            } catch {
                return;
            }
            entries.push({ index, hash });
        });
        return entries;
    });
    if (!initial || initial.length === 0) {
        return [];
    }
    return page.evaluate(async (beforeEntries) => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const canvases = [...document.querySelectorAll("canvas")];
        const staticIndices = [];
        for (const entry of beforeEntries) {
            const canvas = canvases[entry.index];
            if (!canvas) {
                continue;
            }
            try {
                const probe = document.createElement("canvas");
                probe.width = 16;
                probe.height = 16;
                const context = probe.getContext("2d");
                if (!context) {
                    continue;
                }
                context.drawImage(canvas, 0, 0, 16, 16);
                const data = context.getImageData(0, 0, 16, 16).data;
                let value = 2166136261;
                for (let offset = 0; offset < data.length; offset += 4) {
                    value ^= data[offset];
                    value = Math.imul(value, 16777619);
                    value ^= data[offset + 1];
                    value = Math.imul(value, 16777619);
                    value ^= data[offset + 2];
                    value = Math.imul(value, 16777619);
                    value ^= data[offset + 3];
                    value = Math.imul(value, 16777619);
                }
                if ((value >>> 0).toString(16) === entry.hash) {
                    staticIndices.push(entry.index);
                }
            } catch {
                // ignore tainted canvas
            }
        }
        return staticIndices;
    }, initial);
}

export async function collectCrawlCandidates(page, maxStates) {
    if (maxStates <= 0) {
        return [];
    }
    return page.evaluate(
        ({ limit, dangerousSource }) => {
            const dangerous = new RegExp(dangerousSource, "i");
            const prioritySelector = '[aria-haspopup], [aria-expanded], [role="tab"], details > summary';
            const secondarySelector = 'button[aria-pressed], nav button, [class*="tab"] button, [class*="mode"] button';
            const orderedNodes = [];
            const seenNodes = new WeakSet();
            for (const element of document.querySelectorAll(prioritySelector)) {
                if (!seenNodes.has(element)) {
                    seenNodes.add(element);
                    orderedNodes.push(element);
                }
            }
            for (const element of document.querySelectorAll(secondarySelector)) {
                if (!seenNodes.has(element)) {
                    seenNodes.add(element);
                    orderedNodes.push(element);
                }
            }
            // Only explicit, non-submitting disclosure buttons qualify without ARIA.
            for (const button of document.querySelectorAll("button")) {
                if (seenNodes.has(button) || button.form || button.closest("form,[inert],[aria-hidden=true]")) continue;
                const label = (button.getAttribute("aria-label") || button.innerText || "").trim();
                if (/^(?:(?:open|show|view) )?(?:settings|filters?|preferences|menu|details|drawer|sidebar|dialog|help|options)$/i.test(label)) orderedNodes.push(button);
            }
            const candidates = [];
            const seenLabels = new Set();
            for (const element of orderedNodes) {
                if (element.disabled || element.closest("[hidden]")) {
                    continue;
                }
                const style = getComputedStyle(element);
                if (style.display === "none" || style.visibility === "hidden") {
                    continue;
                }
                const box = element.getBoundingClientRect();
                if (box.width < 4 || box.height < 4 || box.right < 0 || box.bottom < 0) {
                    continue;
                }
                const rawLabel = element.getAttribute("aria-label") || element.getAttribute("title") || element.innerText || element.textContent || "";
                const label = rawLabel.trim().replace(/\s+/g, " ").slice(0, 48);
                if (!label || dangerous.test(label) || seenLabels.has(label)) {
                    continue;
                }
                if (element.getAttribute("aria-selected") === "true" || element.getAttribute("aria-current") === "page") {
                    continue;
                }
                if (
                    element.getAttribute("aria-pressed") === "true" &&
                    element.parentElement?.querySelector('button[aria-pressed="false"]')
                ) {
                    continue;
                }
                if (
                    element.getAttribute("aria-checked") === "true" &&
                    element.getAttribute("role") === "radio" &&
                    element.parentElement?.querySelector('[role="radio"][aria-checked="false"]')
                ) {
                    continue;
                }
                seenLabels.add(label);
                const probeId = `probe-${candidates.length}`;
                element.setAttribute("data-loupe-id", probeId);
                candidates.push({ label, probeId });
                if (candidates.length >= limit) {
                    break;
                }
            }
            return candidates;
        },
        { limit: maxStates, dangerousSource: DANGEROUS_LABEL_PATTERN.source }
    );
}

export async function capturePreClickSnapshot(page, probeId, staticCanvasIndices = []) {
    return page.evaluate(({ id, canvasIndices }) => {
        const serializeElementState = (element) => {
            if (!element) {
                return "";
            }
            const attrs = [];
            for (const attr of element.attributes) {
                if (attr.name.startsWith("data-loupe-")) {
                    continue;
                }
                if (attr.name.startsWith("data-") || attr.name.startsWith("aria-")) {
                    attrs.push(`${attr.name}=${attr.value}`);
                }
            }
            attrs.sort();
            const classText = typeof element.className === "string"
                ? element.className.trim().replace(/\s+/g, " ")
                : String(element.className?.baseVal || "").trim();
            const inlineStyle = element.style?.cssText || "";
            return `${element.tagName}:${classText}|${attrs.join(",")}|${inlineStyle}`;
        };
        const buildTriggerGroupSignature = (trigger) => {
            if (!trigger) {
                return "";
            }
            const parent = trigger.parentElement;
            if (!parent) {
                return serializeElementState(trigger);
            }
            const peers = [...parent.children]
                .filter((child) => child.matches('button, a, [role="tab"], [role="button"], [role="radio"], [role="option"], summary'))
                .slice(0, 16);
            if (!peers.includes(trigger)) {
                peers.unshift(trigger);
            }
            return peers.map(serializeElementState).join(";;");
        };
        const readFormValues = () =>
            [...document.querySelectorAll('input:not([type="hidden"]), select, textarea')]
                .slice(0, 40)
                .map((control) => `${control.tagName}:${control.type || ""}:${control.checked ? "1" : "0"}:${control.selectedIndex ?? ""}:${control.value || ""}`)
                .join("|");
        const hashStaticCanvases = (indices) => {
            if (!Array.isArray(indices) || indices.length === 0) {
                return "";
            }
            const canvases = [...document.querySelectorAll("canvas")];
            const hashes = [];
            for (const index of indices) {
                const canvas = canvases[index];
                if (!canvas) {
                    continue;
                }
                try {
                    const probe = document.createElement("canvas");
                    probe.width = 16;
                    probe.height = 16;
                    const context = probe.getContext("2d");
                    if (!context) {
                        continue;
                    }
                    context.drawImage(canvas, 0, 0, 16, 16);
                    const data = context.getImageData(0, 0, 16, 16).data;
                    let value = 2166136261;
                    for (let offset = 0; offset < data.length; offset += 4) {
                        value ^= data[offset];
                        value = Math.imul(value, 16777619);
                        value ^= data[offset + 1];
                        value = Math.imul(value, 16777619);
                        value ^= data[offset + 2];
                        value = Math.imul(value, 16777619);
                        value ^= data[offset + 3];
                        value = Math.imul(value, 16777619);
                    }
                    hashes.push(`${index}:${(value >>> 0).toString(16)}`);
                } catch {
                    // ignore tainted canvas
                }
            }
            return hashes.join(",");
        };

        const body = document.body;
        const trigger = document.querySelector(`[data-loupe-id="${id}"]`);
        const ariaStates = [...document.querySelectorAll("[aria-selected], [aria-pressed], [aria-expanded], [open], [data-state]")]
            .slice(0, 120)
            .map((element) => `${element.tagName}:${element.getAttribute("aria-selected") || ""}:${element.getAttribute("aria-pressed") || ""}:${element.getAttribute("aria-expanded") || ""}:${element.hasAttribute("open")}:${element.getAttribute("data-state") || ""}`)
            .join("|");
        const activeClasses = [...document.querySelectorAll(".active, .is-active, .selected, [aria-current]")]
            .slice(0, 60)
            .map((element) => `${element.tagName}.${[...element.classList].join(".")}`)
            .join("|");
        const fingerprint = {
            url: location.href,
            childCount: body ? body.querySelectorAll("*").length : 0,
            textLength: body ? (body.innerText || "").length : 0,
            ariaStates,
            activeClasses,
            triggerGroupSignature: buildTriggerGroupSignature(trigger),
            formValues: readFormValues(),
            canvasHash: hashStaticCanvases(canvasIndices),
        };

        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        let hasModal = false;
        let floatingCount = 0;

        document.querySelectorAll("[data-loupe-pre-float]").forEach((node) => {
            node.removeAttribute("data-loupe-pre-float");
        });

        for (const element of document.querySelectorAll("body *")) {
            if (element.closest('[hidden], [hidden="until-found"], [aria-hidden="true"]')) {
                continue;
            }
            const style = getComputedStyle(element);
            if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
                continue;
            }
            const rect = element.getBoundingClientRect();
            if (rect.width <= 1 || rect.height <= 1) {
                continue;
            }
            const isModal = element.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]');
            const isBackdrop = style.position === "fixed" && rect.width >= viewportWidth * 0.9 && rect.height >= viewportHeight * 0.9;
            if (isModal || isBackdrop) {
                hasModal = true;
            }
            const isMenu = element.matches('[role="menu"], [role="listbox"], [popover]:popover-open');
            const isFloatingPanel =
                (style.position === "fixed" || style.position === "absolute") &&
                !isBackdrop &&
                !element.matches("header, nav, footer, aside") &&
                rect.width >= 60 &&
                rect.height >= 36 &&
                rect.height < viewportHeight * 0.9;
            if (isModal || isMenu || isFloatingPanel) {
                floatingCount += 1;
                element.setAttribute("data-loupe-pre-float", "1");
            }
        }

        const triggerRectRaw = trigger ? trigger.getBoundingClientRect() : null;
        const triggerRectBefore = triggerRectRaw
            ? {
                  left: triggerRectRaw.left,
                  top: triggerRectRaw.top,
                  right: triggerRectRaw.right,
                  bottom: triggerRectRaw.bottom,
                  width: triggerRectRaw.width,
                  height: triggerRectRaw.height,
              }
            : null;
        const scrollYBefore = window.scrollY;

        const expandedBefore = trigger ? trigger.getAttribute("aria-expanded") : null;
        let siblingOffsets = null;
        if (trigger && (trigger.tagName === "SUMMARY" || trigger.hasAttribute("aria-expanded"))) {
            const rowContainer = trigger.tagName === "SUMMARY" ? trigger.closest("details")?.parentElement : trigger.parentElement;
            if (rowContainer) {
                const triggerRect = trigger.getBoundingClientRect();
                const triggerCenterY = triggerRect.top + triggerRect.height / 2;
                siblingOffsets = [];
                for (const child of rowContainer.children) {
                    if (child === trigger || child.contains(trigger)) {
                        continue;
                    }
                    const control = child.matches("a, button, summary") ? child : child.querySelector("a, button, summary");
                    if (!control) {
                        continue;
                    }
                    const rect = control.getBoundingClientRect();
                    if (rect.width < 4 || rect.height < 4) {
                        continue;
                    }
                    const verticalOverlap = Math.min(rect.bottom, triggerRect.bottom) - Math.max(rect.top, triggerRect.top);
                    if (verticalOverlap <= 4) {
                        continue;
                    }
                    const offsetY = (rect.top + rect.height / 2) - triggerCenterY;
                    const siblingId = `probe-sib-${siblingOffsets.length}`;
                    control.setAttribute("data-loupe-sibling", siblingId);
                    const label = (control.getAttribute("aria-label") || control.innerText || control.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
                    siblingOffsets.push({ siblingId, label, offsetY });
                }
            }
        }

        return {
            fingerprint,
            siblingOffsets,
            hadOverlayBefore: hasModal,
            floatingCountBefore: floatingCount,
            expandedBefore,
            triggerRectBefore,
            scrollYBefore,
        };
    }, { id: probeId, canvasIndices: staticCanvasIndices });
}

export async function capturePostClickSnapshot(
    page,
    probeId,
    siblingOffsetsBefore,
    staticCanvasIndices = [],
    preMeta = {}
) {
    return page.evaluate(({ id, entries, canvasIndices, meta }) => {
        const serializeElementState = (element) => {
            if (!element) {
                return "";
            }
            const attrs = [];
            for (const attr of element.attributes) {
                if (attr.name.startsWith("data-loupe-")) {
                    continue;
                }
                if (attr.name.startsWith("data-") || attr.name.startsWith("aria-")) {
                    attrs.push(`${attr.name}=${attr.value}`);
                }
            }
            attrs.sort();
            const classText = typeof element.className === "string"
                ? element.className.trim().replace(/\s+/g, " ")
                : String(element.className?.baseVal || "").trim();
            const inlineStyle = element.style?.cssText || "";
            return `${element.tagName}:${classText}|${attrs.join(",")}|${inlineStyle}`;
        };
        const buildTriggerGroupSignature = (trigger) => {
            if (!trigger) {
                return "";
            }
            const parent = trigger.parentElement;
            if (!parent) {
                return serializeElementState(trigger);
            }
            const peers = [...parent.children]
                .filter((child) => child.matches('button, a, [role="tab"], [role="button"], [role="radio"], [role="option"], summary'))
                .slice(0, 16);
            if (!peers.includes(trigger)) {
                peers.unshift(trigger);
            }
            return peers.map(serializeElementState).join(";;");
        };
        const readFormValues = () =>
            [...document.querySelectorAll('input:not([type="hidden"]), select, textarea')]
                .slice(0, 40)
                .map((control) => `${control.tagName}:${control.type || ""}:${control.checked ? "1" : "0"}:${control.selectedIndex ?? ""}:${control.value || ""}`)
                .join("|");
        const hashStaticCanvases = (indices) => {
            if (!Array.isArray(indices) || indices.length === 0) {
                return "";
            }
            const canvases = [...document.querySelectorAll("canvas")];
            const hashes = [];
            for (const index of indices) {
                const canvas = canvases[index];
                if (!canvas) {
                    continue;
                }
                try {
                    const probe = document.createElement("canvas");
                    probe.width = 16;
                    probe.height = 16;
                    const context = probe.getContext("2d");
                    if (!context) {
                        continue;
                    }
                    context.drawImage(canvas, 0, 0, 16, 16);
                    const data = context.getImageData(0, 0, 16, 16).data;
                    let value = 2166136261;
                    for (let offset = 0; offset < data.length; offset += 4) {
                        value ^= data[offset];
                        value = Math.imul(value, 16777619);
                        value ^= data[offset + 1];
                        value = Math.imul(value, 16777619);
                        value ^= data[offset + 2];
                        value = Math.imul(value, 16777619);
                        value ^= data[offset + 3];
                        value = Math.imul(value, 16777619);
                    }
                    hashes.push(`${index}:${(value >>> 0).toString(16)}`);
                } catch {
                    // ignore tainted canvas
                }
            }
            return hashes.join(",");
        };

        const body = document.body;
        const trigger = document.querySelector(`[data-loupe-id="${id}"]`);
        const ariaStates = [...document.querySelectorAll("[aria-selected], [aria-pressed], [aria-expanded], [open], [data-state]")]
            .slice(0, 120)
            .map((element) => `${element.tagName}:${element.getAttribute("aria-selected") || ""}:${element.getAttribute("aria-pressed") || ""}:${element.getAttribute("aria-expanded") || ""}:${element.hasAttribute("open")}:${element.getAttribute("data-state") || ""}`)
            .join("|");
        const activeClasses = [...document.querySelectorAll(".active, .is-active, .selected, [aria-current]")]
            .slice(0, 60)
            .map((element) => `${element.tagName}.${[...element.classList].join(".")}`)
            .join("|");
        const fingerprint = {
            url: location.href,
            childCount: body ? body.querySelectorAll("*").length : 0,
            textLength: body ? (body.innerText || "").length : 0,
            ariaStates,
            activeClasses,
            triggerGroupSignature: buildTriggerGroupSignature(trigger),
            formValues: readFormValues(),
            canvasHash: hashStaticCanvases(canvasIndices),
        };

        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        let hasModalNow = false;
        const floatingAfter = [];
        let popoverCoversTrigger = null;
        const triggerRectNow = trigger ? trigger.getBoundingClientRect() : null;

        for (const element of document.querySelectorAll("body *")) {
            if (element.closest('[hidden], [hidden="until-found"], [aria-hidden="true"]')) {
                continue;
            }
            const style = getComputedStyle(element);
            if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
                continue;
            }
            const rect = element.getBoundingClientRect();
            if (rect.width <= 1 || rect.height <= 1) {
                continue;
            }
            const isModal = element.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]');
            const isBackdrop = style.position === "fixed" && rect.width >= viewportWidth * 0.9 && rect.height >= viewportHeight * 0.9;
            if (isModal || isBackdrop) {
                hasModalNow = true;
            }
            const isMenu = element.matches('[role="menu"], [role="listbox"], [popover]:popover-open');
            const isFloatingPanel =
                (style.position === "fixed" || style.position === "absolute") &&
                !isBackdrop &&
                !element.matches("header, nav, footer, aside") &&
                rect.width >= 60 &&
                rect.height >= 36 &&
                rect.height < viewportHeight * 0.9;
            if (isModal || isMenu || isFloatingPanel) {
                floatingAfter.push({
                    left: rect.left,
                    top: rect.top,
                    right: rect.right,
                    bottom: rect.bottom,
                    isModal,
                });
                const isNewFloat = !element.hasAttribute("data-loupe-pre-float");
                if (
                    isNewFloat &&
                    !isModal &&
                    !isBackdrop &&
                    !popoverCoversTrigger &&
                    trigger &&
                    triggerRectNow &&
                    triggerRectNow.width >= 4 &&
                    triggerRectNow.height >= 4 &&
                    !element.contains(trigger) &&
                    !trigger.contains(element)
                ) {
                    const overlapLeft = Math.max(rect.left, triggerRectNow.left);
                    const overlapRight = Math.min(rect.right, triggerRectNow.right);
                    const overlapTop = Math.max(rect.top, triggerRectNow.top);
                    const overlapBottom = Math.min(rect.bottom, triggerRectNow.bottom);
                    if (overlapRight > overlapLeft && overlapBottom > overlapTop) {
                        const overlapArea = (overlapRight - overlapLeft) * (overlapBottom - overlapTop);
                        const triggerArea = triggerRectNow.width * triggerRectNow.height;
                        const overlapRatio = triggerArea > 0 ? overlapArea / triggerArea : 0;
                        if (overlapRatio >= 0.3) {
                            const centerX = (overlapLeft + overlapRight) / 2;
                            const centerY = (overlapTop + overlapBottom) / 2;
                            const topHit = document.elementFromPoint(centerX, centerY);
                            if (topHit && (topHit === element || element.contains(topHit))) {
                                const idPart = element.id ? `#${element.id}` : "";
                                const clsPart =
                                    typeof element.className === "string" && element.className.trim()
                                        ? `.${element.className.trim().split(/\s+/).slice(0, 2).join(".")}`
                                        : "";
                                popoverCoversTrigger = {
                                    popover: `${element.tagName.toLowerCase()}${idPart}${clsPart}`,
                                    overlapRatio: Number(overlapRatio.toFixed(2)),
                                    box: {
                                        left: Math.round(rect.left),
                                        top: Math.round(rect.top),
                                        width: Math.round(rect.width),
                                        height: Math.round(rect.height),
                                    },
                                };
                            }
                        }
                    }
                }
            }
        }
        if (hasModalNow) {
            popoverCoversTrigger = null;
        }
        document.querySelectorAll("[data-loupe-pre-float]").forEach((node) => {
            node.removeAttribute("data-loupe-pre-float");
        });

        let triggerJumpPx = 0;
        const rectBefore = meta?.triggerRectBefore || null;
        const urlBefore = meta?.urlBefore || "";
        const scrollYBefore = Number(meta?.scrollYBefore || 0);
        if (
            !hasModalNow &&
            trigger &&
            triggerRectNow &&
            rectBefore &&
            (!urlBefore || urlBefore === location.href) &&
            Math.abs(window.scrollY - scrollYBefore) <= 4 &&
            triggerRectNow.width > 1 &&
            triggerRectNow.height > 1
        ) {
            const deltaTop = Math.abs(triggerRectNow.top - rectBefore.top);
            if (deltaTop >= 10) {
                triggerJumpPx = Math.round(deltaTop);
            }
        }

        const triggerAfter = trigger
            ? {
                  expanded: trigger.getAttribute("aria-expanded"),
                  hasPopup: trigger.hasAttribute("aria-haspopup"),
                  inDetails: trigger.tagName === "SUMMARY" || Boolean(trigger.closest("details")),
              }
            : { expanded: null, hasPopup: false, inDetails: false };

        const shiftIssues = [];
        if (trigger && Array.isArray(entries) && entries.length > 0) {
            const triggerRect = trigger.getBoundingClientRect();
            const triggerCenterY = triggerRect.top + triggerRect.height / 2;
            for (const entry of entries) {
                const control = document.querySelector(`[data-loupe-sibling="${entry.siblingId}"]`);
                if (!control) {
                    continue;
                }
                control.removeAttribute("data-loupe-sibling");
                const rect = control.getBoundingClientRect();
                if (rect.width < 4 || rect.height < 4) {
                    continue;
                }
                const offsetAfter = (rect.top + rect.height / 2) - triggerCenterY;
                const shift = Math.round(Math.abs(offsetAfter - entry.offsetY));
                if (shift > 8) {
                    shiftIssues.push(`Sibling control "${entry.label}" shifted ${shift}px vertically relative to disclosure trigger`);
                }
            }
        }

        return { fingerprint, shiftIssues, hasModalNow, floatingAfter, triggerAfter, popoverCoversTrigger, triggerJumpPx };
    }, { id: probeId, entries: siblingOffsetsBefore, canvasIndices: staticCanvasIndices, meta: preMeta });
}

export async function readOverlayStatus(page, probeId) {
    return page.evaluate((id) => {
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        let hasModal = false;
        const floatingSurfaces = [];

        for (const element of document.querySelectorAll("body *")) {
            if (element.closest('[hidden], [hidden="until-found"], [aria-hidden="true"]')) {
                continue;
            }
            const style = getComputedStyle(element);
            if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
                continue;
            }
            const rect = element.getBoundingClientRect();
            if (rect.width <= 1 || rect.height <= 1) {
                continue;
            }
            const isModal = element.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]');
            const isBackdrop = style.position === "fixed" && rect.width >= viewportWidth * 0.9 && rect.height >= viewportHeight * 0.9;
            if (isModal || isBackdrop) {
                hasModal = true;
            }
            const isMenu = element.matches('[role="menu"], [role="listbox"], [popover]:popover-open');
            const isFloatingPanel =
                (style.position === "fixed" || style.position === "absolute") &&
                !isBackdrop &&
                !element.matches("header, nav, footer, aside") &&
                rect.width >= 60 &&
                rect.height >= 36 &&
                rect.height < viewportHeight * 0.9;
            if (isModal || isMenu || isFloatingPanel) {
                floatingSurfaces.push({
                    left: rect.left,
                    top: rect.top,
                    right: rect.right,
                    bottom: rect.bottom,
                    isModal,
                });
            }
        }

        const trigger = document.querySelector(`[data-loupe-id="${id}"]`);
        return {
            hasModal,
            floatingSurfaces,
            expanded: trigger ? trigger.getAttribute("aria-expanded") : null,
        };
    }, probeId);
}

async function pollUntilClosed(page, isStillOpen, intervalMs, maxWaitMs) {
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
        await page.waitForTimeout(intervalMs);
        const status = await isStillOpen();
        if (!status.open) {
            return status;
        }
    }
    return isStillOpen();
}

function toStuckHighlightBoxes(surfaces) {
    const modalSurfaces = surfaces.filter((surface) => surface.isModal);
    const targetSurfaces = modalSurfaces.length > 0 ? modalSurfaces : surfaces;
    return targetSurfaces.slice(0, 4).map((surface) => ({
        label: "STUCK",
        left: Math.round(surface.left),
        top: Math.round(surface.top),
        width: Math.round(surface.right - surface.left),
        height: Math.round(surface.bottom - surface.top),
    }));
}

async function findSafeOutsidePoint(page, probeId, floatingRects) {
    return page.evaluate(({ id, rects }) => {
        const width = window.innerWidth;
        const height = window.innerHeight;
        const trigger = document.querySelector(`[data-loupe-id="${id}"]`);
        const blocked = [...rects];
        if (trigger) {
            const rect = trigger.getBoundingClientRect();
            blocked.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom });
        }
        const candidates = [
            { x: 4, y: 4 },
            { x: Math.max(4, width - 4), y: 4 },
            { x: 4, y: Math.max(4, height - 4) },
            { x: Math.max(4, width - 4), y: Math.max(4, height - 4) },
            { x: Math.round(width / 2), y: 4 },
        ];
        const hitRect = (point, rect) =>
            point.x >= rect.left - 2 && point.x <= rect.right + 2 && point.y >= rect.top - 2 && point.y <= rect.bottom + 2;
        return candidates.find((point) => blocked.every((rect) => !hitRect(point, rect))) || { x: 4, y: 4 };
    }, { id: probeId, rects: floatingRects });
}

export async function checkOverlayDismissal(page, probeId, triggerLabel, beforeState, afterOverlayState) {
    const { hasModalNow, floatingAfter, triggerAfter } = afterOverlayState;
    const openedModal = !beforeState.hadOverlayBefore && hasModalNow;
    const openedPopover =
        !openedModal &&
        !triggerAfter.inDetails &&
        ((beforeState.expandedBefore !== "true" &&
            triggerAfter.expanded === "true" &&
            (triggerAfter.hasPopup || floatingAfter.length > beforeState.floatingCountBefore)) ||
            floatingAfter.length > beforeState.floatingCountBefore);

    if (!openedModal && !openedPopover) {
        return {
            issues: [],
            dismissIssues: [],
            stuckBoxes: [],
            focusTrapFindings: [],
            focusTrapBoxes: [],
            cleanupMode: "none",
        };
    }

    if (openedModal) {
        const trapResult = await checkModalFocusTrap(page, triggerLabel);
        await page.keyboard.press("Escape");
        const modalCheck = await pollUntilClosed(
            page,
            async () => {
                const status = await readOverlayStatus(page, probeId);
                return { open: status.hasModal, surfaces: status.floatingSurfaces };
            },
            70,
            350
        );
        if (modalCheck.open) {
            const dismissIssues = [`Dialog opened by "${triggerLabel}" stayed open after pressing Escape`];
            return {
                issues: dismissIssues,
                dismissIssues,
                stuckBoxes: toStuckHighlightBoxes(modalCheck.surfaces),
                focusTrapFindings: trapResult.findings,
                focusTrapBoxes: trapResult.boxes,
                cleanupMode: "modal",
            };
        }
        return {
            issues: [],
            dismissIssues: [],
            stuckBoxes: [],
            focusTrapFindings: trapResult.findings,
            focusTrapBoxes: trapResult.boxes,
            cleanupMode: "none",
        };
    }

    const safePoint = await findSafeOutsidePoint(page, probeId, floatingAfter);
    await page.mouse.click(safePoint.x, safePoint.y).catch(() => {});
    const clickCheck = await pollUntilClosed(
        page,
        async () => {
            const status = await readOverlayStatus(page, probeId);
            const open =
                (triggerAfter.expanded === "true" && status.expanded === "true") ||
                status.floatingSurfaces.length > beforeState.floatingCountBefore;
            return { open, surfaces: status.floatingSurfaces };
        },
        60,
        300
    );

    if (!clickCheck.open) {
        return {
            issues: [],
            dismissIssues: [],
            stuckBoxes: [],
            focusTrapFindings: [],
            focusTrapBoxes: [],
            cleanupMode: "none",
        };
    }

    await page.keyboard.press("Escape");
    const escapeCheck = await pollUntilClosed(
        page,
        async () => {
            const status = await readOverlayStatus(page, probeId);
            const open =
                (triggerAfter.expanded === "true" && status.expanded === "true") ||
                status.floatingSurfaces.length > beforeState.floatingCountBefore;
            return { open, surfaces: status.floatingSurfaces };
        },
        60,
        300
    );

    if (escapeCheck.open) {
        const dismissIssues = [`Popover opened by "${triggerLabel}" stayed open after clicking outside and pressing Escape`];
        return {
            issues: dismissIssues,
            dismissIssues,
            stuckBoxes: toStuckHighlightBoxes(escapeCheck.surfaces),
            focusTrapFindings: [],
            focusTrapBoxes: [],
            cleanupMode: "popover-toggle",
        };
    }

    const dismissIssues = [`Popover opened by "${triggerLabel}" stayed open after clicking outside`];
    return {
        issues: dismissIssues,
        dismissIssues,
        stuckBoxes: toStuckHighlightBoxes(clickCheck.surfaces),
        focusTrapFindings: [],
        focusTrapBoxes: [],
        cleanupMode: "none",
    };
}

export async function dismissOpenOverlay(page) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const stillOpen = await page.evaluate(() => {
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const modal = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')].find(
            (element) => {
                if (element.closest('[hidden], [aria-hidden="true"]')) {
                    return false;
                }
                const style = getComputedStyle(element);
                const rect = element.getBoundingClientRect();
                return style.display !== "none" && style.visibility !== "hidden" && rect.width > 1 && rect.height > 1;
            }
        );
        if (modal) {
            return true;
        }
        return [...document.querySelectorAll("body *")].some((element) => {
            const style = getComputedStyle(element);
            if (style.position !== "fixed" || style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
                return false;
            }
            const rect = element.getBoundingClientRect();
            return rect.width >= viewportWidth * 0.9 && rect.height >= viewportHeight * 0.9;
        });
    });
    if (!stillOpen) {
        return;
    }
    const closeButton = page.locator(
        'dialog[open] [aria-label*="close" i], dialog[open] [aria-label*="dismiss" i], [role="dialog"] [aria-label*="close" i], [role="dialog"] [aria-label*="dismiss" i]'
    ).first();
    if ((await closeButton.count()) > 0 && (await closeButton.isVisible().catch(() => false))) {
        await closeButton.click({ timeout: 1000 }).catch(() => {});
    } else {
        await page.mouse.click(4, 4).catch(() => {});
    }
    await page.waitForTimeout(150);
}

export async function cleanupStuckOverlay(page, probeId, cleanupMode) {
    if (cleanupMode === "modal") {
        await dismissOpenOverlay(page);
    } else if (cleanupMode === "popover-toggle") {
        const targetLocator = page.locator(`[data-loupe-id="${probeId}"]`).first();
        if ((await targetLocator.count()) > 0 && (await targetLocator.isVisible().catch(() => false))) {
            await targetLocator.click({ timeout: 1000 }).catch(() => {});
            await page.waitForTimeout(100);
        }
    }
}
