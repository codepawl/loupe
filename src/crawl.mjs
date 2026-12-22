import { DANGEROUS_LABEL_PATTERN } from "./constants.mjs";

export function fingerprintsDiffer(before, after) {
    return (
        before.url !== after.url ||
        before.childCount !== after.childCount ||
        before.textLength !== after.textLength ||
        before.ariaStates !== after.ariaStates ||
        before.activeClasses !== after.activeClasses
    );
}

export async function collectCrawlCandidates(page, maxStates) {
    if (maxStates <= 0) {
        return [];
    }
    return page.evaluate(
        ({ limit, dangerousSource }) => {
            const dangerous = new RegExp(dangerousSource, "i");
            const selector = '[role="tab"], details > summary, button[aria-expanded], button[aria-haspopup], button[aria-pressed], nav button, [class*="tab"] button, [class*="mode"] button';
            const candidates = [];
            const seenLabels = new Set();
            for (const element of document.querySelectorAll(selector)) {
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

export async function capturePreClickSnapshot(page, probeId) {
    return page.evaluate((id) => {
        const body = document.body;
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
        };

        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        let hasModal = false;
        let floatingCount = 0;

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
            }
        }

        const trigger = document.querySelector(`[data-loupe-id="${id}"]`);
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
        };
    }, probeId);
}

export async function capturePostClickSnapshot(page, probeId, siblingOffsetsBefore) {
    return page.evaluate(({ id, entries }) => {
        const body = document.body;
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
        };

        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        let hasModalNow = false;
        const floatingAfter = [];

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
            }
        }

        const trigger = document.querySelector(`[data-loupe-id="${id}"]`);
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

        return { fingerprint, shiftIssues, hasModalNow, floatingAfter, triggerAfter };
    }, { id: probeId, entries: siblingOffsetsBefore });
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
        return { issues: [], stuckBoxes: [], cleanupMode: "none" };
    }

    if (openedModal) {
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
            return {
                issues: [`Dialog opened by "${triggerLabel}" stayed open after pressing Escape`],
                stuckBoxes: toStuckHighlightBoxes(modalCheck.surfaces),
                cleanupMode: "modal",
            };
        }
        return { issues: [], stuckBoxes: [], cleanupMode: "none" };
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
        return { issues: [], stuckBoxes: [], cleanupMode: "none" };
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
        return {
            issues: [`Popover opened by "${triggerLabel}" stayed open after clicking outside and pressing Escape`],
            stuckBoxes: toStuckHighlightBoxes(escapeCheck.surfaces),
            cleanupMode: "popover-toggle",
        };
    }

    return {
        issues: [`Popover opened by "${triggerLabel}" stayed open after clicking outside`],
        stuckBoxes: toStuckHighlightBoxes(clickCheck.surfaces),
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
