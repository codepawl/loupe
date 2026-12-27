const CSS_BLAME_MAX_FINDINGS = 8;

const CULPRIT_PROPERTIES_BY_KIND = Object.freeze({
    "invisible-icon": ["color", "fill", "stroke", "background-color", "background", "opacity"],
    "svg-viewbox-clipped": ["overflow", "width", "height"],
    "sticky-collision": ["position", "top", "bottom", "inset", "z-index"],
    "anchor-occluded": ["scroll-margin-top", "scroll-margin-block-start", "scroll-margin"],
    "input-icon-overlap": ["padding-right", "padding-inline-end", "padding-left", "padding", "width"],
    "validation-overlap": ["position", "top", "bottom", "transform", "margin-top"],
    "horizontal-overflow": ["width", "min-width", "max-width", "inline-size", "overflow", "overflow-x", "margin-left", "margin-right"],
    overlap: ["position", "top", "left", "right", "bottom", "z-index", "margin-top", "margin-left", "margin-right", "margin-bottom", "transform"],
    "surface-overlap": ["position", "top", "left", "right", "bottom", "z-index", "padding-top", "margin-top", "scroll-margin-top"],
    "text-occluded": ["position", "top", "z-index", "padding-top", "margin-top"],
    "text-collision": ["position", "top", "left", "line-height", "margin-top", "margin-left", "margin-right", "margin-bottom", "transform"],
    "bad-control-wrap": ["width", "max-width", "white-space", "flex-basis", "flex-shrink"],
    "grid-blowout": ["width", "min-width", "max-width", "overflow", "overflow-x", "grid-template-columns"],
    "viewport-clip": ["width", "max-width", "left", "right", "position", "transform"],
    "orphan-wrap": ["display", "flex-wrap", "grid-template-columns", "gap", "max-width", "width"],
    "sibling-size-mismatch": ["height", "width", "min-height", "min-width", "padding", "padding-top", "padding-bottom"],
    "asymmetric-sibling-alignment": ["width", "padding-left", "padding-right", "margin-left", "margin-right"],
    "backdrop-gap": ["width", "max-width", "inline-size", "left", "right", "inset-inline", "object-fit", "transform"],
    "cramped-spacing": ["padding", "padding-top", "padding-right", "padding-bottom", "padding-left", "gap", "border"],
    "contrast-check": ["color", "background", "background-color", "opacity"],
    "apca-contrast": ["color", "background", "background-color", "font-weight", "font-size"],
    "click-intercepted": ["pointer-events", "position", "z-index", "top", "left", "opacity"],
    "dark-mode-native-control-mismatch": ["color-scheme", "background", "background-color"],
    "focus-obscured": ["position", "top", "bottom", "z-index", "scroll-margin-top", "scroll-margin-bottom"],
    "pixel-contrast": ["color", "background", "background-image", "opacity", "text-shadow"],
    "webfont-fallback": ["font-family", "font", "src"],
    "transformed-fixed-trap": ["position", "transform", "filter", "perspective", "backdrop-filter", "contain"],
    "stacking-context-clip": ["overflow", "overflow-x", "overflow-y", "position", "z-index"],
    "unsized-media": ["width", "height", "aspect-ratio", "object-fit"],
    "reduced-motion-ignored": ["animation", "animation-name", "animation-duration", "animation-iteration-count"],
    "popover-covers-trigger": ["position", "top", "bottom", "left", "right", "max-height", "transform"],
    "empty-layout-pane": ["width", "min-width", "display", "flex", "grid-template-columns"],
    "main-content-collapsed": ["display", "width", "min-width", "flex"],
    "vertical-align-drift": ["vertical-align", "align-items", "align-self", "line-height", "margin-top", "padding-top", "transform", "top", "font-family"],
    "column-action-misaligned": ["width", "margin-left", "margin-right", "justify-content", "grid-template-columns"],
    "hover-geometry-shift": ["margin", "margin-left", "margin-right", "padding", "border-width", "width"],
    "prose-block-cramped": ["margin", "margin-top", "margin-bottom"],
    "gestalt-proximity-violation": ["margin", "margin-top", "margin-bottom", "gap", "row-gap"],
    "non-concentric-radius": ["border-radius", "border-top-left-radius", "padding"],
    "destructive-cta-adjacent": ["gap", "margin-left", "margin-right", "background-color", "color", "border-color"],
    "decorative-left-border": ["border-left", "border-left-width", "border-left-color", "border"],
    "status-badge-noise": ["background-color", "border-radius", "border-color", "padding"],
    "narrow-row-hit-target": ["width", "cursor", "position", "padding"],
});

function formatStylesheetLabel(sourceUrl) {
    if (!sourceUrl) {
        return "inline";
    }
    try {
        const cleaned = sourceUrl.split("?")[0].split("#")[0].replace(/\\/g, "/");
        const parts = cleaned.split("/").filter(Boolean);
        return parts.length > 0 ? parts[parts.length - 1] : cleaned;
    } catch {
        return "stylesheet";
    }
}

function findBestPropertyInStyle(cssStyle, culpritList) {
    if (!cssStyle || !Array.isArray(cssStyle.cssProperties)) {
        return null;
    }
    const culpritSet = new Set(culpritList);
    for (const property of cssStyle.cssProperties) {
        if (!property || property.disabled || property.implicit) {
            continue;
        }
        const name = String(property.name || "").toLowerCase();
        if (!culpritSet.has(name)) {
            continue;
        }
        if (property.value === undefined || property.value === "") {
            continue;
        }
        return { name, value: String(property.value).trim().slice(0, 48) };
    }
    return null;
}

function resolveCssBlame(matchedStyles, sheetUrls, culpritProperties) {
    if (!matchedStyles) {
        return "";
    }
    const inlineHit = findBestPropertyInStyle(matchedStyles.inlineStyle, culpritProperties);
    if (inlineHit) {
        return `inline style { ${inlineHit.name}: ${inlineHit.value} }`;
    }
    const matchedRules = Array.isArray(matchedStyles.matchedCSSRules) ? matchedStyles.matchedCSSRules : [];
    for (let index = matchedRules.length - 1; index >= 0; index -= 1) {
        const entry = matchedRules[index];
        const rule = entry && entry.rule;
        if (!rule || rule.origin === "user-agent") {
            continue;
        }
        const hit = findBestPropertyInStyle(rule.style, culpritProperties);
        if (!hit) {
            continue;
        }
        const selectorText = rule.selectorList?.text || "(rule)";
        const trimmedSelector = selectorText.replace(/\s+/g, " ").trim().slice(0, 48);
        const startLine = typeof rule.style?.range?.startLine === "number" ? rule.style.range.startLine + 1 : null;
        const sourceUrl = rule.styleSheetId ? sheetUrls.get(rule.styleSheetId) || "" : "";
        const fileLabel = formatStylesheetLabel(sourceUrl);
        const location = startLine ? `${fileLabel}:${startLine}` : fileLabel;
        return `${location} ${trimmedSelector} { ${hit.name}: ${hit.value} }`;
    }
    return "";
}

// Chromium invalidates document IDs on DOM.documentUpdated. Resolve target
// selectors and matched styles live, even if the document is unchanged.
const sessions = new WeakMap();

async function openSession(context, page) {
    const cdpSession = await context.newCDPSession(page);
    const sheetUrls = new Map();
    cdpSession.on("CSS.styleSheetAdded", ({ header }) => {
        if (header?.styleSheetId) sheetUrls.set(header.styleSheetId, header.sourceURL || "");
    });
    cdpSession.on("CSS.styleSheetRemoved", ({ styleSheetId }) => sheetUrls.delete(styleSheetId));
    try {
        await cdpSession.send("DOM.enable");
        let documentRequest;
        cdpSession.on("DOM.documentUpdated", () => { documentRequest = undefined; });
        const readDocument = () => documentRequest ??= cdpSession.send("DOM.getDocument", {depth:0});
        return { cdpSession, sheetUrls, readDocument };
    } catch (error) {
        await cdpSession.detach().catch(() => {});
        throw error;
    }
}

export function cssBlameTargets(findings) {
    return findings.filter(finding => finding && !finding.cssRule && finding.selector && CULPRIT_PROPERTIES_BY_KIND[finding.kind])
        .slice(0, CSS_BLAME_MAX_FINDINGS);
}

function cssSession(context,page) {
    let pending = sessions.get(page);
    if (!pending) {
        // Request the current DOM root while Chrome indexes the first stylesheets.
        pending = openSession(context, page).then(session => {
            session.ready = session.cdpSession.send("CSS.enable");
            return session;
        });
        sessions.set(page, pending);
    }
    return pending;
}

// Pay for CSS indexing during session setup, not on the first regression.
export async function prepareCssBlame(page) {
    const context = page.context?.();
    if (typeof context?.newCDPSession !== "function" || sessions.has(page)) return;
    const pending = cssSession(context,page);
    try {
        const session = await pending;
        await Promise.all([session.readDocument(),session.ready]);
    } catch {
        if (sessions.get(page) === pending) sessions.delete(page);
        await pending.then(({cdpSession}) => cdpSession.detach()).catch(()=>{});
    }
}

export async function enrichFindingsWithCssBlame(context, page, findings) {
    if (!page || typeof context?.newCDPSession !== "function" || !Array.isArray(findings)) return;
    const targets = cssBlameTargets(findings);
    if (!targets.length) return;
    const pending = cssSession(context,page);
    try {
        const { cdpSession, sheetUrls, ready, readDocument } = await pending;
        const [docResult] = await Promise.all([readDocument(), ready]);
        const rootNodeId = docResult?.root?.nodeId;
        if (!rootNodeId) {
            return;
        }
        await Promise.all(targets.map(async finding => {
            try {
                // A covered button's own CSS does not explain the overlay.
                const selector = finding.hitTest?.selector ?? finding.selector;
                if (finding.hitTest && /::(before|after)$/.test(selector)) return;
                const queryResult = await cdpSession.send("DOM.querySelector", {
                    nodeId: rootNodeId,
                    selector,
                });
                const nodeId = queryResult ? queryResult.nodeId : 0;
                if (!nodeId) {
                    return;
                }
                const matchedStyles = await cdpSession.send("CSS.getMatchedStylesForNode", { nodeId });
                const blame = resolveCssBlame(matchedStyles, sheetUrls, CULPRIT_PROPERTIES_BY_KIND[finding.kind]);
                if (blame) {
                    finding.cssRule = blame;
                }
            } catch {
                // Skip individual node failures (detached nodes, cross-origin shadow DOM).
            }
        }));
    } catch {
        if (sessions.get(page) === pending) {
            sessions.delete(page);
            await pending.then(({ cdpSession }) => cdpSession.detach()).catch(() => {});
        }
    }
}
