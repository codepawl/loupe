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
    {
        dimension: "copy-economy-and-plain-labels",
        prompt: "Are headings, row titles, and buttons plain functional labels without cutesy marketing slogans or redundant helper paragraphs explaining obvious controls?",
    },
    {
        dimension: "subtraction-pass",
        prompt: "Identify any low-signal chrome (filler greetings, unrequested KPI strips, redundant filter bars, or repeated per-row metadata) that could be deleted without losing core user value.",
    },
    {
        dimension: "decision-anchor-conventions",
        prompt: "Are high-commitment summaries (totals, billing amounts, irreversible counts) anchored directly beside the final confirm CTA, matching real-world app conventions?",
    },
]);

const SCW_WALKTHROUGH_PROTOCOL = Object.freeze({
    executionMode: "interactive-browser-trajectory",
    references: [
        "CHI 2026 Synthetic Cognitive Walkthrough Study 2 (arXiv:2512.03568)",
        "UXBench-Web Coverage-Gated Exploration (arXiv:2606.16262)",
    ],
    facilitatorRules: Object.freeze([
        "Assign one concrete first-time-user goal without naming hidden UI selectors or optimal paths.",
        "Forbid reading source code during the walkthrough so judgments reflect real user perception.",
        "Enforce coverage gating: block early finish until every target screen or primary control in the flow is exercised.",
        "Keep the full multi-step interaction history visible at every step; never judge from a single static screenshot.",
        "Explicitly report when an action leaves the screen unchanged so the evaluator flags no-op feedback or loops.",
    ]),
    evaluatorPerScreenSchema: Object.freeze({
        currentState: "Plain-language summary of what the user thinks this screen is for.",
        possibleActions: Object.freeze([
            Object.freeze({
                action: "Visible interactive control or navigation path",
                rationale: "Why a first-time user might consider clicking it",
                confidence: "low | medium | high",
            }),
        ]),
        nextAction: "Chosen action (or explicit back, scroll, or escape if stuck).",
        nextActionRationale: "Why this step appears to advance the goal.",
        confusionRating: "not at all confusing | slightly confusing | very confusing",
        confusionRationale:
            "Decoupled from next-action picking: judge whether this screen clearly contributes to the goal, signals the next step, and confirms the prior action.",
    }),
    reportRubric: Object.freeze([
        {
            dimension: "goal-state-clarity",
            prompt: "Is the screen purpose and current progress obvious on arrival?",
            evidenceConfidence: "low | med | high",
        },
        {
            dimension: "navigation-scent",
            prompt: "Do labels and controls accurately predict where clicks lead before acting?",
            evidenceConfidence: "low | med | high",
        },
        {
            dimension: "action-feedback",
            prompt: "Does every action show clear immediate state change, confirmation, or loading feedback?",
            evidenceConfidence: "low | med | high",
        },
        {
            dimension: "flow-efficiency",
            prompt: "Can a first-time user complete the goal without redundant steps or distracting dead-ends?",
            evidenceConfidence: "low | med | high",
        },
        {
            dimension: "error-recovery",
            prompt: "When validation or empty states occur, can the user understand what happened and recover?",
            evidenceConfidence: "low | med | high",
        },
        {
            dimension: "trust-transparency",
            prompt: "Are destructive actions, scope, pricing, or irreversible steps clearly separated and explained, with totals or summaries anchored beside the commit CTA?",
            evidenceConfidence: "low | med | high",
        },
        {
            dimension: "scanability-accessibility",
            prompt: "Can the user scan hierarchy, key actions, and keyboard/focus flow without visual confusion?",
            evidenceConfidence: "low | med | high",
        },
    ]),
});

const VALID_MODES = new Set(["craft", "walkthrough", "both"]);

function resolveHandoffMode(rawMode) {
    const cleaned = String(rawMode || "craft").trim().toLowerCase();
    return VALID_MODES.has(cleaned) ? cleaned : "craft";
}

function resolveInteractiveCount(probeResult) {
    if (!probeResult || !Array.isArray(probeResult.viewports) || probeResult.viewports.length === 0) {
        return 0;
    }
    return probeResult.viewports.reduce(
        (maxCount, report) => Math.max(maxCount, Number(report?.base?.interactiveCount || 0)),
        0
    );
}

export function buildVlmHandoff(
    probeResult,
    { tasteBankDir = "", archetype = "", scope = "", mode = "craft", userGoal = "" } = {}
) {
    const resolvedMode = resolveHandoffMode(mode);
    if (!probeResult || !probeResult.passed) {
        return {
            shouldEscalate: false,
            mode: resolvedMode,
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
    if (tasteBankDir && fs.existsSync(tasteBankDir) && resolvedMode !== "walkthrough") {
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

    const packet = {
        shouldEscalate: true,
        mode: resolvedMode,
        reason: "Deterministic checks passed with zero unresolved findings. Safe to run calibrated review.",
        url: probeResult.url || "",
        deterministicFindings: 0,
        deterministicWarnings: probeResult.totalWarnings || 0,
        evidence,
        tasteReferences,
        rubric: resolvedMode === "walkthrough" ? [] : CRAFT_RUBRIC.slice(),
        guardrail:
            "Return PASS unless a clear craft or usability defect is verified by evidence. Do not re-report contrast, overflow, overlap, or truncation already cleared by deterministic checks.",
    };

    if (resolvedMode === "walkthrough" || resolvedMode === "both") {
        packet.walkthrough = {
            userGoal: String(userGoal || "").trim(),
            targetUrl: probeResult.url || "",
            interactiveCount: resolveInteractiveCount(probeResult),
            protocol: SCW_WALKTHROUGH_PROTOCOL,
        };
    }

    return packet;
}
