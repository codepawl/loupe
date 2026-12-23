import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { getDaemonStatus, runViaDaemon, startDaemon, stopDaemon } from "./daemon.mjs";
import { runProbe } from "./probe.mjs";
import { formatAgentSummary, formatSummary } from "./report.mjs";

const PACKAGE_VERSION = JSON.parse(
    fs.readFileSync(new URL("../package.json", import.meta.url), "utf8")
).version;

const DEFAULT_PROTOCOL_VERSION = "2024-11-05";

const PROBE_UI_SCHEMA = {
    type: "object",
    properties: {
        url: { type: "string", description: "Target HTTP(S) URL to probe." },
        file: { type: "string", description: "Local HTML file path to serve and probe." },
        preset: { type: "string", enum: ["default", "app", "landing", "strict"], description: "Optional preset." },
        viewports: {
            type: "array",
            items: { type: "string" },
            description: "Viewport presets (desktop, narrow, mobile, reflow) or WxH strings.",
        },
        crawl: { type: "boolean", description: "Click safe interactive controls to inspect state transitions." },
        maxStates: { type: "integer", minimum: 0, description: "Max interactive controls clicked per viewport." },
        stress: { type: "boolean", description: "Expand visible UI text by 1.5x to stress wrapping." },
        strictWarnings: { type: "boolean", description: "Treat warnings as failures." },
        ignoreRules: { type: "array", items: { type: "string" }, description: "Rule IDs to ignore." },
        ignoreUrls: { type: "array", items: { type: "string" }, description: "URL substrings or wildcards to ignore." },
        screenshotsDirectory: { type: "string", description: "Optional folder for overview and cropped PNGs." },
        noScreenshots: { type: "boolean", description: "Skip saving failure screenshots." },
        saveBaselinePath: { type: "string", description: "Save JSON result as a baseline file." },
        format: { type: "string", enum: ["agent", "text", "json"], default: "agent" },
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
            description: "Viewport presets (desktop, narrow, mobile, reflow) or WxH strings.",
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

const TOOL_DEFINITIONS = [
    {
        name: "probe_ui",
        description:
            "Inspect a rendered web page (URL or local HTML file) for layout overlaps, wrapping, contrast, bloat, focus issues, broken media, and dead controls.",
        inputSchema: PROBE_UI_SCHEMA,
    },
    {
        name: "diff_ui_baseline",
        description:
            "Probe a rendered page and compare against a saved loupe JSON baseline to catch new findings or UI bloat (chrome height, button count, pill count).",
        inputSchema: DIFF_BASELINE_SCHEMA,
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
    if (args.saveBaselinePath) {
        payload.saveBaselinePath = path.resolve(cwd, String(args.saveBaselinePath));
    }
    if (args.baselinePath) {
        payload.baselinePath = path.resolve(cwd, String(args.baselinePath));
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

        if (name === "probe_ui" || name === "diff_ui_baseline") {
            if (name === "diff_ui_baseline" && (!args.baselinePath || typeof args.baselinePath !== "string")) {
                throw new Error('Missing required parameter "baselinePath".');
            }
            const format = args.format === "json" || args.format === "text" || args.format === "agent" ? args.format : "agent";
            const useDaemon = args.useDaemon === undefined ? true : Boolean(args.useDaemon);
            const payload = buildProbePayload(args, cwd);
            const result = useDaemon
                ? await runViaDaemonFn(payload, "/probe")
                : await runProbeFn({ ...payload, onProgress: null });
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
