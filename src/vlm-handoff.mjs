import fs from "node:fs";
import { queryTasteBank } from "./taste.mjs";

const CRAFT_RUBRIC = Object.freeze([
    {
        dimension: "visual-hierarchy",
        prompt: "Does the eye immediately land on the headline and primary action before secondary metadata?",
    },
    {
        dimension: "whitespace-rhythm",
        prompt: "Are margins, section gaps, and card padding balanced without cramped corners or accidental empty bands?",
    },
    {
        dimension: "surface-cohesion",
        prompt: "Do borders, typography weights, and media framing feel intentional and consistent across sections?",
    },
    {
        dimension: "dark-mode-harmony",
        prompt: "If a dark capture is present, are surfaces, icons, borders, and native controls harmoniously dimmed without washed patches?",
    },
    {
        dimension: "mobile-ergonomics",
        prompt: "At 390px, are actions easy to scan and tap with clean stacking and no awkward single-item orphans?",
    },
]);

export function buildVlmHandoff(probeResult, { tasteBankDir = "", archetype = "", scope = "" } = {}) {
    if (!probeResult || !probeResult.passed) {
        return {
            shouldEscalate: false,
            reason: "Deterministic checks have unresolved findings. Fix all deterministic findings before escalating to VLM review.",
            url: probeResult?.url || "",
            deterministicFindings: probeResult?.totalFindings || 0,
            deterministicWarnings: probeResult?.totalWarnings || 0,
            evidence: [],
            tasteReferences: [],
            rubric: [],
            guardrail: "",
        };
    }

    const proofFiles = probeResult.proof?.files || {};
    const evidence = [];
    const pushIfPresent = (label, filePath) => {
        if (filePath) {
            evidence.push({ label, path: filePath });
        }
    };
    pushIfPresent("desktop-light", proofFiles.desktopLight);
    pushIfPresent("desktop-dark", proofFiles.desktopDark);
    pushIfPresent("tablet-light", proofFiles.tabletLight);
    pushIfPresent("mobile-light", proofFiles.mobileLight);
    pushIfPresent("crop-hero", proofFiles.cropHero);
    pushIfPresent("crop-controls", proofFiles.cropControls);
    pushIfPresent("states-strip", proofFiles.statesStrip);
    pushIfPresent("diff-pair", proofFiles.diffPair);

    let tasteReferences = [];
    if (tasteBankDir && fs.existsSync(tasteBankDir)) {
        try {
            const queried = queryTasteBank({
                bankDir: tasteBankDir,
                archetype: archetype || undefined,
                scope: scope || undefined,
                limit: 3,
            });
            tasteReferences = (queried.entries || []).map((entry) => ({
                id: entry.id,
                scope: entry.scope,
                archetype: entry.archetype,
                winPath: entry.winPath,
                losePath: entry.losePath || "",
                note: entry.note,
            }));
        } catch {
            tasteReferences = [];
        }
    }

    return {
        shouldEscalate: true,
        reason: "Deterministic checks passed with zero unresolved findings. Safe to run calibrated visual craft review.",
        url: probeResult.url || "",
        deterministicFindings: 0,
        deterministicWarnings: probeResult.totalWarnings || 0,
        evidence,
        tasteReferences,
        rubric: CRAFT_RUBRIC.slice(),
        guardrail:
            "Return PASS unless a clear visual craft defect is visible at 1:1 crop scale. Do not re-report contrast, overflow, overlap, or truncation already cleared by deterministic checks.",
    };
}
