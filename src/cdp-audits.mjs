const GENERIC_FONT_FAMILIES = new Set([
    "serif",
    "sans-serif",
    "monospace",
    "cursive",
    "fantasy",
    "system-ui",
    "ui-sans-serif",
    "ui-serif",
    "ui-monospace",
    "ui-rounded",
    "emoji",
    "math",
    "fangsong",
    "-apple-system",
    "blinkmacsystemfont",
    "segoe ui",
    "roboto",
    "helvetica",
    "helvetica neue",
    "arial",
    "consolas",
    "menlo",
    "monaco",
]);

const MAX_FONT_CHECKS = 6;

function normalizeFamilyName(rawName) {
    return String(rawName || "")
        .replace(/^['"]+|['"]+$/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}

function matchesIgnoreUrl(candidateUrl, ignoreUrls) {
    if (!candidateUrl || !Array.isArray(ignoreUrls) || ignoreUrls.length === 0) {
        return false;
    }
    const lowerUrl = String(candidateUrl).toLowerCase();
    return ignoreUrls.some((pattern) => {
        if (!pattern) {
            return false;
        }
        if (pattern.includes("*")) {
            const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
            return new RegExp(escaped, "i").test(candidateUrl);
        }
        return lowerUrl.includes(pattern.toLowerCase());
    });
}

export async function createCdpAuditSession(context, page, { ignoreRuleSet = new Set(), ignoreUrls = [] } = {}) {
    const noop = {
        findings: [],
        warnings: [],
        cdpSession: null,
        async dispose() {},
    };
    if (!context || !page || typeof context.newCDPSession !== "function") {
        return noop;
    }

    let cdpSession = null;
    const findings = [];
    const warnings = [];
    const seenKeys = new Set();

    const pushUnique = (targetList, kind, keyDetail, entry) => {
        if (ignoreRuleSet.has(kind)) {
            return;
        }
        const key = `${kind}:${keyDetail}`;
        if (seenKeys.has(key)) {
            return;
        }
        seenKeys.add(key);
        targetList.push({ kind, ...entry });
    };

    try {
        cdpSession = await context.newCDPSession(page);
        cdpSession.on("Audits.issueAdded", (event) => {
            const issue = event && event.issue;
            if (!issue || !issue.code) {
                return;
            }
            const details = issue.details || {};
            if (issue.code === "QuirksModeIssue" && details.quirksModeIssueDetails) {
                const info = details.quirksModeIssueDetails;
                if (info.isLimitedQuirksMode === false) {
                    pushUnique(warnings, "quirks-mode", "full-quirks", {
                        element: "document",
                        message: "Page renders in Quirks Mode due to a missing or malformed <!doctype html> declaration",
                    });
                }
            } else if (issue.code === "MixedContentIssue" && details.mixedContentIssueDetails) {
                const info = details.mixedContentIssueDetails;
                const blockedUrl = info.insecureURL || "";
                if (info.resolutionStatus === "MixedContentBlocked" && !matchesIgnoreUrl(blockedUrl, ignoreUrls)) {
                    pushUnique(findings, "mixed-content", blockedUrl || info.resourceType || "mixed", {
                        element: blockedUrl || "document",
                        message: `Blocked mixed-content ${info.resourceType || "resource"}: ${blockedUrl}`,
                    });
                }
            } else if (issue.code === "ContentSecurityPolicyIssue" && details.contentSecurityPolicyIssueDetails) {
                const info = details.contentSecurityPolicyIssueDetails;
                const blockedUrl = info.blockedURL || "";
                if (info.isReportOnly === true || matchesIgnoreUrl(blockedUrl, ignoreUrls)) {
                    return;
                }
                const directive = info.violatedDirective || "CSP";
                pushUnique(warnings, "csp-violation", `${directive}:${blockedUrl}`, {
                    element: blockedUrl || "document",
                    message: `CSP blocked ${blockedUrl || "inline resource"} (directive: ${directive})`,
                });
            } else if (issue.code === "CorsIssue" && details.corsIssueDetails) {
                const info = details.corsIssueDetails;
                const corsUrl = info.request?.url || "";
                if (info.isWarning === true || matchesIgnoreUrl(corsUrl, ignoreUrls)) {
                    return;
                }
                const reason = info.corsErrorStatus?.corsError || "CORS error";
                pushUnique(findings, "cors-error", `${reason}:${corsUrl}`, {
                    element: corsUrl || "request",
                    message: `CORS error (${reason}) for ${corsUrl || "cross-origin request"}`,
                });
            }
        });
        await cdpSession.send("Audits.enable");
    } catch {
        if (cdpSession) {
            await cdpSession.detach().catch(() => {});
            cdpSession = null;
        }
        return noop;
    }

    return {
        findings,
        warnings,
        cdpSession,
        async dispose() {
            if (cdpSession) {
                const active = cdpSession;
                cdpSession = null;
                await active.detach().catch(() => {});
            }
        },
    };
}

export async function checkPlatformWebfontFallback(auditSession, page, ignoreRuleSet = new Set()) {
    if (!auditSession || !auditSession.cdpSession || !page) {
        return [];
    }
    if (ignoreRuleSet && ignoreRuleSet.has("webfont-fallback")) {
        return [];
    }

    const candidates = await page
        .evaluate((maxChecks) => {
            if (!document.fonts || typeof document.fonts.forEach !== "function") {
                return [];
            }
            const declaredFamilies = new Set();
            document.fonts.forEach((fontFace) => {
                if (!fontFace || !fontFace.family) {
                    return;
                }
                const cleaned = String(fontFace.family).replace(/^['"]+|['"]+$/g, "").trim().toLowerCase();
                if (cleaned) {
                    declaredFamilies.add(cleaned);
                }
            });
            if (declaredFamilies.size === 0) {
                return [];
            }

            const buildSelector = (element) => {
                if (element.id && /^[a-zA-Z][\w-]*$/.test(element.id)) {
                    return `#${element.id}`;
                }
                const parts = [];
                let current = element;
                for (let depth = 0; current && current.nodeType === 1 && current !== document.body && depth < 4; depth += 1) {
                    let part = current.tagName.toLowerCase();
                    if (current.id && /^[a-zA-Z][\w-]*$/.test(current.id)) {
                        parts.unshift(`#${current.id}`);
                        break;
                    }
                    const cls =
                        typeof current.className === "string"
                            ? current.className.trim().split(/\s+/).filter((token) => /^[a-zA-Z_-][\w-]*$/.test(token)).slice(0, 2)
                            : [];
                    if (cls.length > 0) {
                        part += `.${cls.join(".")}`;
                    }
                    const parent = current.parentElement;
                    if (parent) {
                        const sameTag = Array.from(parent.children).filter((child) => child.tagName === current.tagName);
                        if (sameTag.length > 1) {
                            part += `:nth-of-type(${sameTag.indexOf(current) + 1})`;
                        }
                    }
                    parts.unshift(part);
                    current = parent;
                }
                return parts.join(" > ");
            };

            const results = [];
            const seenFamilies = new Set();
            const elements = document.querySelectorAll("h1, h2, p, button, a");
            for (const element of elements) {
                if (results.length >= maxChecks) {
                    break;
                }
                const rect = element.getBoundingClientRect();
                if (rect.width < 12 || rect.height < 12) {
                    continue;
                }
                const text = (element.innerText || element.textContent || "").trim();
                if (text.length < 3) {
                    continue;
                }
                const primaryFont = (window.getComputedStyle(element).fontFamily || "")
                    .split(",")[0]
                    .replace(/^['"]+|['"]+$/g, "")
                    .trim();
                const normalized = primaryFont.toLowerCase();
                if (!normalized || !declaredFamilies.has(normalized) || seenFamilies.has(normalized)) {
                    continue;
                }
                const selector = buildSelector(element);
                if (!selector) {
                    continue;
                }
                seenFamilies.add(normalized);
                results.push({
                    selector,
                    requestedFamily: primaryFont,
                    normalizedFamily: normalized,
                });
            }
            return results;
        }, MAX_FONT_CHECKS)
        .catch(() => []);

    if (!Array.isArray(candidates) || candidates.length === 0) {
        return [];
    }

    const warnings = [];
    const cdp = auditSession.cdpSession;
    try {
        await cdp.send("DOM.enable");
        await cdp.send("CSS.enable");
        const doc = await cdp.send("DOM.getDocument", { depth: 0 });
        const rootNodeId = doc && doc.root ? doc.root.nodeId : 0;
        if (!rootNodeId) {
            return [];
        }
        for (const item of candidates) {
            if (GENERIC_FONT_FAMILIES.has(item.normalizedFamily)) {
                continue;
            }
            try {
                const query = await cdp.send("DOM.querySelector", {
                    nodeId: rootNodeId,
                    selector: item.selector,
                });
                const nodeId = query ? query.nodeId : 0;
                if (!nodeId) {
                    continue;
                }
                const result = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
                const fonts = Array.isArray(result?.fonts) ? result.fonts : [];
                if (fonts.length === 0) {
                    continue;
                }
                const hasRequestedOrCustom = fonts.some((font) => {
                    const renderedName = normalizeFamilyName(font.familyName);
                    return font.isCustomFont === true || renderedName === item.normalizedFamily || renderedName.includes(item.normalizedFamily);
                });
                if (!hasRequestedOrCustom) {
                    const actualNames = Array.from(new Set(fonts.map((font) => font.familyName).filter(Boolean))).slice(0, 2);
                    warnings.push({
                        kind: "webfont-fallback",
                        element: item.selector,
                        selector: item.selector,
                        message: `Requested webfont "${item.requestedFamily}" fell back to platform font (${actualNames.join(", ") || "unknown"})`,
                    });
                }
            } catch {
                // Skip individual node failures.
            }
        }
    } catch {
        return [];
    }

    return warnings;
}
