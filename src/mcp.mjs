import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { getDaemonStatus, runViaDaemon, startDaemon, stopDaemon } from "./daemon.mjs";
import { runProbe } from "./probe.mjs";
import { writeLastRunReceipt } from "./receipt.mjs";
import { discoverRoutes } from "./routes.mjs";
import { formatAgentSummary, formatSummary } from "./report.mjs";
import { buildVlmHandoff } from "./vlm-handoff.mjs";
import {
    addTasteEntry,
    buildVariantReviewHtml,
    initTasteBank,
    listTasteBank,
    queryTasteBank,
} from "./taste.mjs";

const PACKAGE_VERSION = JSON.parse(
    fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")
).version;

const DEFAULT_PROTOCOL_VERSION = "2024-11-05";

const PROBE_UI_SCHEMA = {
    type: "object",
    properties: {
        url: { type: "string", description: "Target HTTP(S) URL to probe." },
        file: { type: "string", description: "Local HTML file path to serve and probe." },
        preset: { type: "string", enum: ["default", "responsive", "app", "landing", "strict"], description: "Optional preset." },
        viewports: {
            type: "array",
            items: { type: "string" },
            description: "Viewport presets (desktop-lg, desktop, tablet, tablet-landscape, narrow, mobile, reflow) or WxH strings.",
        },
        crawl: { type: "boolean", description: "Click safe interactive controls to inspect state transitions." },
        noReceipt: { type: "boolean", description: "Skip history and local rule counters." },
        maxStates: { type: "integer", minimum: 0, description: "Max interactive controls clicked per viewport." },
        stress: { type: "boolean", description: "Expand visible UI text by 1.5x to stress wrapping." },
        strictWarnings: { type: "boolean", description: "Treat warnings as failures." },
        inferDesign: { type: "boolean", description: "Infer spacing, type and corner radius from repeated components." },
        slopCopy: { type: "boolean", description: "Warn on generic AI marketing clichés in visible headings/paragraphs (auto-enabled in landing preset)." },
        a11y: { type: "boolean", description: "Run opt-in axe-core accessibility audit (requires optional axe-core)." },
        ignoreRules: { type: "array", items: { type: "string" }, description: "Rule IDs to ignore." },
        ignoreUrls: { type: "array", items: { type: "string" }, description: "URL substrings or wildcards to ignore." },
        screenshotsDirectory: { type: "string", description: "Optional folder for overview and cropped PNGs." },
        noScreenshots: { type: "boolean", description: "Skip saving failure screenshots." },
        proofDir: { type: "string", description: "Optional folder to capture a clean HiDPI Proof Pack (crops, state strip, grid, proof-sheet, review.html)." },
        themes: {
            type: "array",
            items: { type: "string", enum: ["light", "dark"] },
            description: "Themes to capture when proofDir is set.",
        },
        dpr: { type: "number", minimum: 1, maximum: 3, description: "Device pixel ratio (proofDir defaults to 2)." },
        beforePath: { type: "string", description: "Previous image or proof directory to generate diff-pair.png." },
        saveBaselinePath: { type: "string", description: "Save JSON result as a baseline file." },
        storageStatePath: { type: "string", description: "Playwright storageState JSON file for authenticated pages." },
        extraHTTPHeaders: { type: "object", additionalProperties: { type: "string" }, description: "Extra HTTP request headers." },
        sweep: {
            oneOf: [{ type: "boolean" }, { type: "integer", minimum: 1 }],
            description: "Extract @media breakpoint edges from CSS and sweep them (up to N widths, default 6).",
        },
        pixelContrast: { type: "boolean", description: "Run default-pass dual-capture pixel contrast over media/gradients." },
        vlmHandoff: { type: "boolean", description: "Include calibrated VLM escalation packet when deterministic checks pass." },
        format: { type: "string", enum: ["agent", "text", "json", "github", "sarif"], default: "agent" },
        useDaemon: { type: "boolean", default: true, description: "Reuse warm Chromium daemon when true." },
    },
};

const DIFF_BASELINE_SCHEMA = {
    type: "object",
    required: ["baselinePath"],
    properties: {
        url: { type: "string", description: "Target HTTP(S) URL to probe." },
        file: { type: "string", description: "Local HTML file path to serve and probe." },
        baselinePath: { type: "string", description: "Path to saved loupe baseline JSON file." },
        viewports: {
            type: "array",
            items: { type: "string" },
            description: "Viewport presets (desktop-lg, desktop, tablet, tablet-landscape, narrow, mobile, reflow) or WxH strings.",
        },
        crawl: { type: "boolean", description: "Click safe interactive controls to inspect state transitions." },
        maxStates: { type: "integer", minimum: 0 },
        stress: { type: "boolean", description: "Expand visible UI text by 1.5x." },
        strictWarnings: { type: "boolean", description: "Fail on new warnings as well as findings/bloat." },
        ignoreRules: { type: "array", items: { type: "string" } },
        ignoreUrls: { type: "array", items: { type: "string" } },
        noScreenshots: { type: "boolean" },
        format: { type: "string", enum: ["agent", "text", "json"], default: "agent" },
        useDaemon: { type: "boolean", default: true },
    },
};

const DAEMON_SCHEMA = {
    type: "object",
    required: ["action"],
    properties: {
        action: { type: "string", enum: ["status", "start", "stop"] },
    },
};

const TASTE_BANK_SCHEMA = {
    type: "object",
    required: ["action"],
    properties: {
        action: { type: "string", enum: ["init", "add", "query", "list", "review"] },
        bankDir: { type: "string", description: "Optional override for the taste bank directory." },
        winPath: { type: "string", description: "Winning screenshot path (for add)." },
        losePath: { type: "string", description: "Optional losing screenshot path (for add)." },
        note: { type: "string", description: "Short rationale for why the winner was chosen (for add)." },
        archetype: { type: "string", description: "UI archetype such as gallery, dashboard, docs, or tool." },
        scope: { type: "string", description: "Taste scope such as general or a project name." },
        tags: { type: "array", items: { type: "string" } },
        limit: { type: "integer", minimum: 1 },
        variants: { type: "array", items: { type: "string" }, description: "Variant image paths (for review)." },
        labels: { type: "array", items: { type: "string" }, description: "Optional labels matching variants." },
        outPath: { type: "string", description: "Output HTML path (for review)." },
        title: { type: "string", description: "Title for variant review HTML." },
    },
};

const DISCOVER_ROUTES_SCHEMA = {
    type: "object",
    required: ["baseUrl"],
    properties: {
        baseUrl: { type: "string", description: "Base HTTP(S) URL to discover routes from." },
        projectDir: { type: "string", description: "Optional local framework project directory to scan static routes." },
        maxRoutes: { type: "integer", minimum: 1, default: 10 },
        storageStatePath: { type: "string" },
        extraHTTPHeaders: { type: "object", additionalProperties: { type: "string" } },
    },
};

const VLM_HANDOFF_SCHEMA = {
    type: "object",
    required: ["probeResult"],
    properties: {
        probeResult: { type: "object", description: "JSON result returned by probe_ui." },
        tasteBankDir: { type: "string", description: "Optional Taste Bank directory for anchored references." },
        archetype: { type: "string" },
        scope: { type: "string" },
        mode: {
            type: "string",
            enum: ["craft", "walkthrough", "both"],
            default: "craft",
            description: "Review mode: visual craft rubric, SCW Study 2 interactive walkthrough protocol, or both.",
        },
        userGoal: {
            type: "string",
            description: "Concrete first-time-user goal for walkthrough or both mode.",
        },
    },
};

const TOOL_DEFINITIONS = [
    {
        name: "loupe_miss",
        description: "Capture, verify or locally export a UI regression. Review local crops before sharing.",
        inputSchema: {type:"object", required:["action"], properties:{
            action:{enum:["start","finish","export"]}, template:{enum:["action-clip","hint-contrast","squeezed-copy"]},
            id:{type:"string"}, url:{type:"string"}, width:{type:"integer"}, height:{type:"integer"},
            also:{type:"string"}, crops:{type:"boolean"}, recent:{type:"boolean"}, storageStatePath:{type:"string"},
        }},
    },
    {
        name: "loupe_rules",
        description: "List, dismiss or disable local checks for this project.",
        inputSchema: {type:"object",required:["action"],properties:{
            action:{enum:["list","dismiss","disable"]},template:{type:"string"},
        }},
    },
    {
        name: "probe_ui",
        description:
            "Inspect a rendered web page (URL or local HTML file) for layout overlaps, wrapping, contrast, bloat, focus issues, broken media, and dead controls. Supports proofDir for clean HiDPI visual proof packs.",
        inputSchema: PROBE_UI_SCHEMA,
    },
    {
        name: "diff_ui_baseline",
        description:
            "Probe a rendered page and compare against a saved loupe JSON baseline to catch new findings or UI bloat (chrome height, button count, pill count).",
        inputSchema: DIFF_BASELINE_SCHEMA,
    },
    {
        name: "discover_routes",
        description: "Discover same-origin routes via sitemap.xml and optional local framework route files.",
        inputSchema: DISCOVER_ROUTES_SCHEMA,
    },
    {
        name: "vlm_handoff",
        description: "Build a calibrated VLM craft-review escalation packet gated strictly on deterministic PASS.",
        inputSchema: VLM_HANDOFF_SCHEMA,
    },
    {
        name: "taste_bank",
        description:
            "Initialize, record, query, list, or build full-size instant-flip variant review HTML for visual taste anchors.",
        inputSchema: TASTE_BANK_SCHEMA,
    },
    {
        name: "loupe_daemon",
        description: "Check status, start, or stop the persistent warm Chromium daemon used by loupe.",
        inputSchema: DAEMON_SCHEMA,
    },
];

function renderResult(result, format) {
    if (format === "json") {
        return JSON.stringify(result, null, 2);
    }
    if (format === "text") {
        return formatSummary(result).trimEnd();
    }
    return formatAgentSummary(result).trimEnd();
}

function buildProbePayload(args, cwd) {
    const url = typeof args.url === "string" ? args.url.trim() : "";
    const rawFile = typeof args.file === "string" ? args.file.trim() : "";
    if (!url && !rawFile) {
        throw new Error('Provide either "url" or "file".');
    }
    const payload = {
        url,
        file: rawFile ? path.resolve(cwd, rawFile) : "",
    };
    if (args.preset !== undefined) {
        payload.preset = args.preset;
    }
    if (args.viewports !== undefined) {
        payload.viewports = args.viewports;
    }
    if (args.crawl !== undefined) {
        payload.crawl = Boolean(args.crawl);
    }
    if (args.maxStates !== undefined) {
        payload.maxStates = args.maxStates;
    }
    if (args.stress !== undefined) {
        payload.stress = Boolean(args.stress);
    }
    if (args.strictWarnings !== undefined) {
        payload.strictWarnings = Boolean(args.strictWarnings);
    }
    if (args.inferDesign !== undefined) payload.inferDesign = Boolean(args.inferDesign);
    if (args.slopCopy !== undefined) {
        payload.slopCopy = Boolean(args.slopCopy);
    }
    if (args.a11y !== undefined) {
        payload.a11y = Boolean(args.a11y);
    }
    if (args.ignoreRules !== undefined) {
        payload.ignoreRules = args.ignoreRules;
    }
    if (args.ignoreUrls !== undefined) {
        payload.ignoreUrls = args.ignoreUrls;
    }
    if (args.screenshotsDirectory) {
        payload.screenshotsDirectory = path.resolve(cwd, String(args.screenshotsDirectory));
    }
    if (args.noScreenshots !== undefined) {
        payload.noScreenshots = Boolean(args.noScreenshots);
    }
    if (args.proofDir) {
        payload.proofDirectory = path.resolve(cwd, String(args.proofDir));
    }
    if (args.themes !== undefined) {
        payload.themes = args.themes;
    }
    if (args.dpr !== undefined) {
        payload.dpr = args.dpr;
    }
    if (args.beforePath) {
        payload.beforePath = path.resolve(cwd, String(args.beforePath));
    }
    if (args.saveBaselinePath) {
        payload.saveBaselinePath = path.resolve(cwd, String(args.saveBaselinePath));
    }
    if (args.baselinePath) {
        payload.baselinePath = path.resolve(cwd, String(args.baselinePath));
    }
    if (args.storageStatePath) {
        payload.storageStatePath = path.resolve(cwd, String(args.storageStatePath));
    }
    if (args.extraHTTPHeaders && typeof args.extraHTTPHeaders === "object" && !Array.isArray(args.extraHTTPHeaders)) {
        payload.extraHTTPHeaders = args.extraHTTPHeaders;
    }
    if (args.sweep !== undefined) {
        payload.sweep = args.sweep;
    }
    if (args.pixelContrast !== undefined) {
        payload.pixelContrast = Boolean(args.pixelContrast);
    }
    if (args.vlmHandoff !== undefined) {
        payload.vlmHandoff = Boolean(args.vlmHandoff);
    }
    return payload;
}

function makeRpcResult(id, result) {
    return { jsonrpc: "2.0", id, result };
}

function makeRpcError(id, code, message) {
    return { jsonrpc: "2.0", id, error: { code, message } };
}

export function createMcpHandler({
    runProbeFn = runProbe,
    runViaDaemonFn = runViaDaemon,
    daemonControl = { status: getDaemonStatus, start: startDaemon, stop: stopDaemon },
    cwd = process.cwd(),
} = {}) {
    async function executeTool(name, rawArgs) {
        const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
        if (name === "loupe_miss" || name === "loupe_rules") {
            const { ruleCommand } = await import("./rules/commands.mjs");
            const result = await ruleCommand({...args, group:name === "loupe_miss" ? "miss" : "rules", projectDir:cwd}, cwd);
            return {content:[{type:"text",text:JSON.stringify(result,null,2)}],isError:false};
        }
        if (name === "loupe_daemon") {
            const action = args.action;
            if (action === "status") {
                const status = await daemonControl.status();
                return { content: [{ type: "text", text: JSON.stringify(status) }], isError: false };
            }
            if (action === "start") {
                const status = await daemonControl.start();
                return { content: [{ type: "text", text: JSON.stringify(status) }], isError: false };
            }
            if (action === "stop") {
                const status = await daemonControl.stop();
                return { content: [{ type: "text", text: JSON.stringify(status) }], isError: false };
            }
            throw new Error(`Invalid daemon action "${action}". Use status, start, or stop.`);
        }

        if (name === "taste_bank") {
            const action = args.action;
            const resolvedBank = args.bankDir ? path.resolve(cwd, String(args.bankDir)) : "";
            let result;
            if (action === "init") {
                result = initTasteBank(resolvedBank);
            } else if (action === "add") {
                result = addTasteEntry({
                    bankDir: resolvedBank,
                    winPath: args.winPath ? path.resolve(cwd, String(args.winPath)) : "",
                    losePath: args.losePath ? path.resolve(cwd, String(args.losePath)) : "",
                    note: args.note,
                    archetype: args.archetype,
                    scope: args.scope,
                    tags: args.tags,
                });
            } else if (action === "query") {
                result = queryTasteBank({
                    bankDir: resolvedBank,
                    archetype: args.archetype,
                    scope: args.scope,
                    limit: args.limit,
                });
            } else if (action === "list") {
                result = listTasteBank(resolvedBank);
            } else if (action === "review") {
                result = buildVariantReviewHtml({
                    variants: Array.isArray(args.variants)
                        ? args.variants.map((item) => path.resolve(cwd, String(item)))
                        : [],
                    labels: args.labels,
                    outPath: args.outPath ? path.resolve(cwd, String(args.outPath)) : "",
                    title: args.title,
                });
            } else {
                throw new Error(`Invalid taste_bank action "${action}". Use init, add, query, list, or review.`);
            }
            return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], isError: false };
        }

        if (name === "discover_routes") {
            const discovered = await discoverRoutes({
                baseUrl: String(args.baseUrl || ""),
                projectDir: args.projectDir ? path.resolve(cwd, String(args.projectDir)) : "",
                maxRoutes: args.maxRoutes || 10,
                storageStatePath: args.storageStatePath ? path.resolve(cwd, String(args.storageStatePath)) : "",
                extraHTTPHeaders: args.extraHTTPHeaders || {},
            });
            return { content: [{ type: "text", text: JSON.stringify(discovered, null, 2) }], isError: false };
        }

        if (name === "vlm_handoff") {
            const packet = buildVlmHandoff(args.probeResult, {
                tasteBankDir: args.tasteBankDir ? path.resolve(cwd, String(args.tasteBankDir)) : "",
                archetype: args.archetype || "",
                scope: args.scope || "",
                mode: args.mode || "craft",
                userGoal: args.userGoal || "",
            });
            return { content: [{ type: "text", text: JSON.stringify(packet, null, 2) }], isError: false };
        }

        if (name === "probe_ui" || name === "diff_ui_baseline") {
            if (name === "diff_ui_baseline" && (!args.baselinePath || typeof args.baselinePath !== "string")) {
                throw new Error('Missing required parameter "baselinePath".');
            }
            const format = args.format === "json" || args.format === "text" || args.format === "agent" ? args.format : "agent";
            const useDaemon = args.useDaemon === undefined ? true : Boolean(args.useDaemon);
            const payload = buildProbePayload(args, cwd);
            payload.projectDir = cwd;
            payload.noReceipt = args.noReceipt === true || process.env.LOUPE_NO_RECEIPT === "1";
            const result = useDaemon
                ? await runViaDaemonFn(payload, "/probe")
                : await runProbeFn({ ...payload, onProgress: null });
            if (!payload.noReceipt) writeLastRunReceipt(result);
            return {
                content: [{ type: "text", text: renderResult(result, format) }],
                isError: false,
            };
        }

        throw new Error(`Unknown tool "${name}".`);
    }

    async function handleMessage(message) {
        if (!message || typeof message !== "object" || message.jsonrpc !== "2.0") {
            return makeRpcError(message?.id ?? null, -32600, "Invalid JSON-RPC request.");
        }
        const hasId = Object.prototype.hasOwnProperty.call(message, "id");
        const id = message.id;
        const method = message.method;

        if (!hasId) {
            return null;
        }
        if (typeof method !== "string") {
            return makeRpcError(id, -32600, "Missing method.");
        }

        if (method === "initialize") {
            const clientVersion = message.params?.protocolVersion;
            const protocolVersion = typeof clientVersion === "string" && clientVersion ? clientVersion : DEFAULT_PROTOCOL_VERSION;
            return makeRpcResult(id, {
                protocolVersion,
                capabilities: { tools: {} },
                serverInfo: { name: "loupe", version: PACKAGE_VERSION },
            });
        }
        if (method === "ping") {
            return makeRpcResult(id, {});
        }
        if (method === "tools/list") {
            return makeRpcResult(id, { tools: TOOL_DEFINITIONS });
        }
        if (method === "tools/call") {
            const toolName = message.params?.name;
            const toolArgs = message.params?.arguments || {};
            try {
                const outcome = await executeTool(toolName, toolArgs);
                return makeRpcResult(id, outcome);
            } catch (error) {
                return makeRpcResult(id, {
                    content: [{ type: "text", text: `loupe error: ${error.message}` }],
                    isError: true,
                });
            }
        }

        return makeRpcError(id, -32601, `Method not found: ${method}`);
    }

    return { handleMessage };
}

export async function runMcpServer(inputStream = process.stdin, outputStream = process.stdout) {
    const handler = createMcpHandler();
    const writeMessage = (payload) => {
        if (!payload) {
            return;
        }
        outputStream.write(JSON.stringify(payload) + "\n");
    };

    const lineReader = readline.createInterface({
        input: inputStream,
        crlfDelay: Infinity,
        terminal: false,
    });

    let queue = Promise.resolve();
    await new Promise((resolve) => {
        lineReader.on("line", (rawLine) => {
            const trimmed = rawLine.trim();
            if (!trimmed) {
                return;
            }
            queue = queue.then(async () => {
                let parsed;
                try {
                    parsed = JSON.parse(trimmed);
                } catch {
                    writeMessage(makeRpcError(null, -32700, "Parse error"));
                    return;
                }
                const response = await handler.handleMessage(parsed);
                writeMessage(response);
            });
        });
        lineReader.on("close", () => {
            queue.then(resolve, resolve);
        });
    });
}
