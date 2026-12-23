import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MAX_A11Y_FINDINGS = 20;
const MAX_A11Y_WARNINGS = 20;

export function resolveAxeCorePath(searchRoots = []) {
    const candidateBaseUrls = [import.meta.url];
    for (const root of searchRoots) {
        if (root) {
            candidateBaseUrls.push(pathToFileURL(path.join(root, "package.json")).href);
        }
    }
    for (const baseUrl of candidateBaseUrls) {
        try {
            const moduleRequire = createRequire(baseUrl);
            return moduleRequire.resolve("axe-core/axe.min.js");
        } catch {
            // Try next search root.
        }
    }
    throw new Error('Optional dependency "axe-core" is required for --a11y. Install it with: npm install -D axe-core');
}

export async function runAxeAudit(page, options = {}) {
    const ignoreRuleSet = options.ignoreRuleSet || new Set();
    if (ignoreRuleSet.has("a11y")) {
        return { findings: [], warnings: [], highlightBoxes: [] };
    }

    const axePath = resolveAxeCorePath(options.searchRoots || []);
    const hasAxe = await page.evaluate(() => typeof window.axe !== "undefined").catch(() => false);
    if (!hasAxe) {
        await page.addScriptTag({ path: axePath });
    }

    const violations = await page.evaluate(async () => {
        if (!window.axe || typeof window.axe.run !== "function") {
            return [];
        }
        const results = await window.axe.run(document, {
            resultTypes: ["violations"],
        });
        return (results.violations || []).map((violation) => ({
            id: violation.id,
            impact: violation.impact || "moderate",
            help: violation.help || violation.description || violation.id,
            nodes: (violation.nodes || []).slice(0, 6).map((node) => {
                const selectorList = Array.isArray(node.target) ? node.target : [];
                const selector = selectorList.length > 0 ? String(selectorList[0]) : "";
                let box = null;
                let elementLabel = selector || "document";
                if (selector) {
                    try {
                        const matched = document.querySelector(selector);
                        if (matched) {
                            const rect = matched.getBoundingClientRect();
                            if (rect.width > 0 && rect.height > 0) {
                                box = {
                                    left: Math.round(rect.left),
                                    top: Math.round(rect.top),
                                    width: Math.round(rect.width),
                                    height: Math.round(rect.height),
                                };
                            }
                            const idPart = matched.id ? `#${matched.id}` : "";
                            const classPart = [...matched.classList].slice(0, 2).join(".");
                            const text = (matched.getAttribute("aria-label") || matched.textContent || "")
                                .trim()
                                .replace(/\s+/g, " ")
                                .slice(0, 40);
                            elementLabel = `${matched.tagName.toLowerCase()}${idPart}${classPart ? "." + classPart : ""}${text ? ` "${text}"` : ""}`;
                        }
                    } catch {
                        // Keep raw selector when complex shadow selector fails querySelector.
                    }
                }
                return { selector, element: elementLabel, box };
            }),
        }));
    });

    const findings = [];
    const warnings = [];
    const highlightBoxes = [];

    for (const violation of violations) {
        if (ignoreRuleSet.has(`a11y:${violation.id}`) || ignoreRuleSet.has(violation.id)) {
            continue;
        }
        const isBlocking = violation.impact === "critical" || violation.impact === "serious";
        for (const node of violation.nodes) {
            const entry = {
                kind: "a11y",
                ruleId: violation.id,
                element: node.element,
                selector: node.selector,
                message: `[axe:${violation.id}] ${violation.help} (${violation.impact})`,
                ...(node.box ? { box: node.box } : {}),
            };
            if (isBlocking) {
                if (findings.length < MAX_A11Y_FINDINGS) {
                    findings.push(entry);
                    if (node.box) {
                        highlightBoxes.push({ label: "A11Y", ...node.box });
                    }
                }
            } else if (warnings.length < MAX_A11Y_WARNINGS) {
                warnings.push(entry);
            }
        }
    }

    return { findings, warnings, highlightBoxes };
}
