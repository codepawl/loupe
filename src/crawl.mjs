import { DANGEROUS_LABEL_PATTERN } from "./constants.mjs";

export async function readPageFingerprint(page) {
    return page.evaluate(() => {
        const body = document.body;
        const ariaStates = [...document.querySelectorAll("[aria-selected], [aria-pressed], [aria-expanded], [open], [data-state]")]
            .slice(0, 120)
            .map((element) => `${element.tagName}:${element.getAttribute("aria-selected") || ""}:${element.getAttribute("aria-pressed") || ""}:${element.getAttribute("aria-expanded") || ""}:${element.hasAttribute("open")}:${element.getAttribute("data-state") || ""}`)
            .join("|");
        const activeClasses = [...document.querySelectorAll(".active, .is-active, .selected, [aria-current]")]
            .slice(0, 60)
            .map((element) => `${element.tagName}.${[...element.classList].join(".")}`)
            .join("|");
        return {
            url: location.href,
            childCount: body ? body.querySelectorAll("*").length : 0,
            textLength: body ? (body.innerText || "").length : 0,
            ariaStates,
            activeClasses,
        };
    });
}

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
                const label = (element.getAttribute("aria-label") || element.getAttribute("title") || element.textContent || "")
                    .trim()
                    .replace(/\s+/g, " ")
                    .slice(0, 48);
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

export async function hasOpenOverlay(page) {
    return page.evaluate(() => {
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
}

export async function dismissOpenOverlay(page) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    if (!(await hasOpenOverlay(page))) {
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

export async function readTriggerExpandedState(page, probeId) {
    return page.evaluate((id) => {
        const trigger = document.querySelector(`[data-loupe-id="${id}"]`);
        if (!trigger) {
            return { expanded: null, hasPopup: false, inDetails: false };
        }
        return {
            expanded: trigger.getAttribute("aria-expanded"),
            hasPopup: trigger.hasAttribute("aria-haspopup"),
            inDetails: trigger.tagName === "SUMMARY" || Boolean(trigger.closest("details")),
        };
    }, probeId);
}

export async function snapshotFloatingSurfaces(page) {
    return page.evaluate(() => {
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const isBackdrop = (element) => {
            const style = getComputedStyle(element);
            if (style.position !== "fixed") {
                return false;
            }
            const rect = element.getBoundingClientRect();
            return rect.width >= viewportWidth * 0.9 && rect.height >= viewportHeight * 0.9;
        };
        const isVisible = (element) => {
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
        const surfaces = [];
        for (const element of document.querySelectorAll("body *")) {
            if (!isVisible(element)) {
                continue;
            }
            const isModal = element.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]');
            const isMenu = element.matches('[role="menu"], [role="listbox"], [popover]:popover-open');
            const style = getComputedStyle(element);
            const rect = element.getBoundingClientRect();
            const isFloatingPanel =
                (style.position === "fixed" || style.position === "absolute") &&
                !isBackdrop(element) &&
                !element.matches("header, nav, footer, aside") &&
                rect.width >= 60 &&
                rect.height >= 36 &&
                rect.height < viewportHeight * 0.9;
            if (isModal || isMenu || isFloatingPanel) {
                surfaces.push({
                    left: rect.left,
                    top: rect.top,
                    right: rect.right,
                    bottom: rect.bottom,
                    isModal,
                });
            }
        }
        return surfaces;
    });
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

export async function verifyAndDismissOverlay(page, probeId, triggerLabel, beforeState) {
    const issues = [];
    const hasModalNow = await hasOpenOverlay(page);
    const floatingAfter = await snapshotFloatingSurfaces(page);
    const triggerAfter = await readTriggerExpandedState(page, probeId);
    const openedModal = !beforeState.hadOverlayBefore && hasModalNow;
    const openedPopover =
        !openedModal &&
        !triggerAfter.inDetails &&
        ((beforeState.expandedBefore !== "true" &&
            triggerAfter.expanded === "true" &&
            (triggerAfter.hasPopup || floatingAfter.length > beforeState.floatingCountBefore)) ||
            floatingAfter.length > beforeState.floatingCountBefore);

    if (!openedModal && !openedPopover) {
        return issues;
    }

    if (openedModal) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(150);
        if (await hasOpenOverlay(page)) {
            issues.push(`Dialog opened by "${triggerLabel}" stayed open after pressing Escape`);
            await dismissOpenOverlay(page);
        }
        return issues;
    }

    const safePoint = await findSafeOutsidePoint(page, probeId, floatingAfter);
    await page.mouse.click(safePoint.x, safePoint.y).catch(() => {});
    await page.waitForTimeout(150);
    const floatingAfterClick = await snapshotFloatingSurfaces(page);
    const triggerAfterClick = await readTriggerExpandedState(page, probeId);
    const stillOpenAfterClick =
        (triggerAfter.expanded === "true" && triggerAfterClick.expanded === "true") ||
        floatingAfterClick.length > beforeState.floatingCountBefore;

    if (stillOpenAfterClick) {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(150);
        const floatingAfterEscape = await snapshotFloatingSurfaces(page);
        const triggerAfterEscape = await readTriggerExpandedState(page, probeId);
        const stillOpenAfterEscape =
            (triggerAfter.expanded === "true" && triggerAfterEscape.expanded === "true") ||
            floatingAfterEscape.length > beforeState.floatingCountBefore;
        if (stillOpenAfterEscape) {
            issues.push(`Popover opened by "${triggerLabel}" stayed open after clicking outside and pressing Escape`);
            const targetLocator = page.locator(`[data-loupe-id="${probeId}"]`).first();
            if ((await targetLocator.count()) > 0 && (await targetLocator.isVisible().catch(() => false))) {
                await targetLocator.click({ timeout: 1000 }).catch(() => {});
                await page.waitForTimeout(100);
            }
        } else {
            issues.push(`Popover opened by "${triggerLabel}" stayed open after clicking outside`);
        }
    }
    return issues;
}

export async function measureSiblingOffsetsBefore(page, probeId) {
    return page.evaluate((id) => {
        const trigger = document.querySelector(`[data-loupe-id="${id}"]`);
        if (!trigger) {
            return null;
        }
        const isDisclosure = trigger.tagName === "SUMMARY" || trigger.hasAttribute("aria-expanded");
        if (!isDisclosure) {
            return null;
        }
        const rowContainer = trigger.tagName === "SUMMARY" ? trigger.closest("details")?.parentElement : trigger.parentElement;
        if (!rowContainer) {
            return null;
        }
        const triggerRect = trigger.getBoundingClientRect();
        const triggerCenterY = triggerRect.top + triggerRect.height / 2;
        const siblings = [];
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
            const siblingId = `probe-sib-${siblings.length}`;
            control.setAttribute("data-loupe-sibling", siblingId);
            const label = (control.getAttribute("aria-label") || control.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
            siblings.push({
                siblingId,
                label,
                offsetY,
            });
        }
        return siblings;
    }, probeId);
}

export async function measureSiblingShiftIssues(page, probeId, beforeList) {
    if (!Array.isArray(beforeList) || beforeList.length === 0) {
        return [];
    }
    return page.evaluate(({ id, entries }) => {
        const trigger = document.querySelector(`[data-loupe-id="${id}"]`);
        if (!trigger) {
            return [];
        }
        const triggerRect = trigger.getBoundingClientRect();
        const triggerCenterY = triggerRect.top + triggerRect.height / 2;
        const issues = [];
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
                issues.push(`Sibling control "${entry.label}" shifted ${shift}px vertically relative to disclosure trigger`);
            }
        }
        return issues;
    }, { id: probeId, entries: beforeList });
}
