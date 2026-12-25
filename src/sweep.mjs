const DEFAULT_FALLBACK_WIDTHS = [320, 640, 767, 1023];
const MIN_SWEEP_WIDTH = 320;
const MAX_SWEEP_WIDTH = 1920;
const DEDUPE_DISTANCE_PX = 12;

export async function extractBreakpointViewports(page, { maxWidths = 6, existingViewports = [] } = {}) {
    const rawEdges = await page
        .evaluate(() => {
            const rootFontSize = parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
            const toPixels = (valueText, unitText) => {
                const value = Number(valueText);
                if (!Number.isFinite(value) || value <= 0) {
                    return null;
                }
                const unit = String(unitText || "px").toLowerCase();
                if (unit === "em" || unit === "rem") {
                    return Math.round(value * rootFontSize);
                }
                if (unit === "px") {
                    return Math.round(value);
                }
                return null;
            };

            const edges = [];
            const parseMediaText = (mediaText) => {
                if (!mediaText) {
                    return;
                }
                const minMaxPattern = /(min|max)-width\s*:\s*([\d.]+)(px|em|rem)/gi;
                let match;
                while ((match = minMaxPattern.exec(mediaText)) !== null) {
                    const widthPx = toPixels(match[2], match[3]);
                    if (!widthPx) {
                        continue;
                    }
                    if (match[1].toLowerCase() === "min") {
                        edges.push(widthPx - 1, widthPx);
                    } else {
                        edges.push(widthPx, widthPx + 1);
                    }
                }

                const rangePattern = /width\s*(>=|<=|>|<)\s*([\d.]+)(px|em|rem)/gi;
                while ((match = rangePattern.exec(mediaText)) !== null) {
                    const widthPx = toPixels(match[2], match[3]);
                    if (!widthPx) {
                        continue;
                    }
                    const op = match[1];
                    if (op === ">=") {
                        edges.push(widthPx - 1, widthPx);
                    } else if (op === ">") {
                        edges.push(widthPx, widthPx + 1);
                    } else if (op === "<=") {
                        edges.push(widthPx, widthPx + 1);
                    } else if (op === "<") {
                        edges.push(widthPx - 1, widthPx);
                    }
                }

                const reverseRangePattern = /([\d.]+)(px|em|rem)\s*(<=|<|>=|>)\s*width/gi;
                while ((match = reverseRangePattern.exec(mediaText)) !== null) {
                    const widthPx = toPixels(match[1], match[2]);
                    if (!widthPx) {
                        continue;
                    }
                    edges.push(widthPx - 1, widthPx);
                }
            };

            const walkRules = (ruleList) => {
                if (!ruleList) {
                    return;
                }
                for (let index = 0; index < ruleList.length; index += 1) {
                    const rule = ruleList[index];
                    if (!rule) {
                        continue;
                    }
                    if (typeof CSSMediaRule !== "undefined" && rule instanceof CSSMediaRule) {
                        parseMediaText(rule.conditionText || rule.media?.mediaText || "");
                        walkRules(rule.cssRules);
                    } else if (rule.cssRules) {
                        walkRules(rule.cssRules);
                    }
                }
            };

            for (const sheet of Array.from(document.styleSheets || [])) {
                try {
                    if (sheet.media && sheet.media.mediaText) {
                        parseMediaText(sheet.media.mediaText);
                    }
                    walkRules(sheet.cssRules);
                } catch {
                    // Cross-origin stylesheets throw SecurityError when reading cssRules.
                }
            }

            return edges;
        })
        .catch(() => []);

    const existingWidths = (existingViewports || []).map((viewport) => Number(viewport.width)).filter(Number.isFinite);
    const candidates = rawEdges.length > 0 ? rawEdges : DEFAULT_FALLBACK_WIDTHS;
    const clamped = candidates
        .map((width) => Math.round(width))
        .filter((width) => width >= MIN_SWEEP_WIDTH && width <= MAX_SWEEP_WIDTH);
    clamped.sort((first, second) => first - second);

    const selected = [];
    for (const width of clamped) {
        if (selected.length >= maxWidths) {
            break;
        }
        const nearExisting = existingWidths.some((existing) => Math.abs(existing - width) <= DEDUPE_DISTANCE_PX);
        if (nearExisting) {
            continue;
        }
        const nearSelected = selected.some((chosen) => Math.abs(chosen - width) <= DEDUPE_DISTANCE_PX);
        if (nearSelected) {
            continue;
        }
        selected.push(width);
    }

    return selected.map((width) => ({
        name: `sweep-${width}x${width <= 480 ? 844 : width <= 900 ? 900 : 800}`,
        width,
        height: width <= 480 ? 844 : width <= 900 ? 900 : 800,
        touch: width <= 820,
        isMobile: false,
    }));
}
