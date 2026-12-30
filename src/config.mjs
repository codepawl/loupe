import fs from "node:fs";
import path from "node:path";
import { PROBE_PRESETS, createDefaultOptions } from "./constants.mjs";

const CONFIG_FILENAME = ".louperc.json";

const ALLOWED_CONFIG_KEYS = new Set([
    "preset",
    "targets",
    "viewports",
    "crawl",
    "maxStates",
    "readyExpression",
    "waitMilliseconds",
    "screenshotsDirectory",
    "noScreenshots",
    "proofDirectory",
    "themes",
    "dpr",
    "beforePath",
    "strictWarnings",
    "slopCopy",
    "inferDesign",
    "textLoad",
    "a11y",
    "stress",
    "baseline",
    "saveBaseline",
    "storageState",
    "extraHTTPHeaders",
    "sweep",
    "serve",
    "serveTimeout",
    "discover",
    "projectDir",
    "deep",
    "probeInputs",
    "pixelContrast",
    "vlmHandoff",
    "ignore",
    "ignoreRules",
    "ignoreUrls",
    "format",
    "daemon",
]);

function normalizeTargetItem(entry, baseDirectory) {
    if (typeof entry === "string") {
        const trimmed = entry.trim();
        if (!trimmed) {
            throw new Error(`Invalid empty target in ${CONFIG_FILENAME}.`);
        }
        if (/^https?:\/\//i.test(trimmed)) {
            return { url: trimmed };
        }
        return { file: path.resolve(baseDirectory, trimmed) };
    }
    if (entry && typeof entry === "object") {
        if (typeof entry.url === "string" && entry.url.trim()) {
            return { url: entry.url.trim() };
        }
        if (typeof entry.file === "string" && entry.file.trim()) {
            return { file: path.resolve(baseDirectory, entry.file.trim()) };
        }
    }
    throw new Error(`Invalid target entry in ${CONFIG_FILENAME}: ${JSON.stringify(entry)}.`);
}

function dedupeStrings(lists) {
    const seen = new Set();
    const result = [];
    for (const list of lists) {
        if (!Array.isArray(list)) {
            continue;
        }
        for (const item of list) {
            if (typeof item !== "string") {
                throw new Error(`Invalid ignore entry "${item}". Expected a string.`);
            }
            const trimmed = item.trim();
            if (trimmed && !seen.has(trimmed)) {
                seen.add(trimmed);
                result.push(trimmed);
            }
        }
    }
    return result;
}

export function findConfigFile(startDirectory) {
    let current = path.resolve(startDirectory);
    for (let depth = 0; depth < 6; depth += 1) {
        const candidate = path.join(current, CONFIG_FILENAME);
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return candidate;
        }
        const parent = path.dirname(current);
        if (parent === current) {
            break;
        }
        current = parent;
    }
    return null;
}

export function loadConfigFile(configPath) {
    const resolvedPath = path.resolve(configPath);
    if (!fs.existsSync(resolvedPath)) {
        throw new Error(`Config file not found: ${resolvedPath}`);
    }
    let parsed;
    try {
        parsed = JSON.parse(fs.readFileSync(resolvedPath, "utf8"));
    } catch (error) {
        throw new Error(`Invalid JSON in ${resolvedPath}: ${error.message}`);
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error(`Invalid config in ${resolvedPath}: expected a JSON object.`);
    }
    for (const key of Object.keys(parsed)) {
        if (!ALLOWED_CONFIG_KEYS.has(key)) {
            throw new Error(`Unknown config key "${key}" in ${resolvedPath}.`);
        }
    }
    if (parsed.preset !== undefined) {
        const presetKey = String(parsed.preset).trim().toLowerCase();
        if (!PROBE_PRESETS[presetKey]) {
            throw new Error(
                `Invalid preset "${parsed.preset}" in ${resolvedPath}. Valid presets: ${Object.keys(PROBE_PRESETS).join(", ")}.`
            );
        }
    }
    const baseDirectory = path.dirname(resolvedPath);
    const ignoreObject = parsed.ignore && typeof parsed.ignore === "object" && !Array.isArray(parsed.ignore)
        ? parsed.ignore
        : null;
    if (parsed.ignore !== undefined && !ignoreObject) {
        throw new Error(`Invalid "ignore" in ${resolvedPath}: expected an object with optional "rules" and "urls" arrays.`);
    }
    if (ignoreObject) {
        for (const ignoreKey of Object.keys(ignoreObject)) {
            if (ignoreKey !== "rules" && ignoreKey !== "urls") {
                throw new Error(`Unknown ignore key "${ignoreKey}" in ${resolvedPath}. Expected "rules" or "urls".`);
            }
        }
    }
    const normalized = { configPath: resolvedPath };
    if (parsed.preset !== undefined) {
        normalized.preset = String(parsed.preset).trim().toLowerCase();
    }
    if (parsed.targets !== undefined) {
        if (!Array.isArray(parsed.targets)) {
            throw new Error(`Invalid "targets" in ${resolvedPath}: expected an array.`);
        }
        normalized.targets = parsed.targets.map((entry) => normalizeTargetItem(entry, baseDirectory));
    }
    if (parsed.viewports !== undefined) {
        normalized.viewports = parsed.viewports;
    }
    if (parsed.crawl !== undefined) {
        normalized.crawl = Boolean(parsed.crawl);
    }
    if (parsed.maxStates !== undefined) {
        normalized.maxStates = parsed.maxStates;
    }
    if (parsed.readyExpression !== undefined) {
        normalized.readyExpression = String(parsed.readyExpression);
    }
    if (parsed.waitMilliseconds !== undefined) {
        normalized.waitMilliseconds = parsed.waitMilliseconds;
    }
    if (parsed.screenshotsDirectory !== undefined) {
        normalized.screenshotsDirectory = parsed.screenshotsDirectory
            ? path.resolve(baseDirectory, String(parsed.screenshotsDirectory))
            : "";
    }
    if (parsed.noScreenshots !== undefined) {
        normalized.noScreenshots = Boolean(parsed.noScreenshots);
    }
    if (parsed.strictWarnings !== undefined) {
        normalized.strictWarnings = Boolean(parsed.strictWarnings);
    }
    if (parsed.inferDesign !== undefined) normalized.inferDesign = Boolean(parsed.inferDesign);
    if (parsed.textLoad !== undefined) normalized.textLoad = Boolean(parsed.textLoad);
    if (parsed.slopCopy !== undefined) {
        normalized.slopCopy = Boolean(parsed.slopCopy);
    }
    if (parsed.a11y !== undefined) {
        normalized.a11y = Boolean(parsed.a11y);
    }
    if (parsed.stress !== undefined) {
        normalized.stress = Boolean(parsed.stress);
    }
    if (parsed.baseline !== undefined) {
        normalized.baselinePath = parsed.baseline
            ? path.resolve(baseDirectory, String(parsed.baseline))
            : "";
    }
    if (parsed.saveBaseline !== undefined) {
        normalized.saveBaselinePath = parsed.saveBaseline
            ? path.resolve(baseDirectory, String(parsed.saveBaseline))
            : "";
    }
    if (parsed.storageState !== undefined) {
        normalized.storageStatePath = parsed.storageState
            ? path.resolve(baseDirectory, String(parsed.storageState))
            : "";
    }
    if (parsed.extraHTTPHeaders !== undefined) {
        if (!parsed.extraHTTPHeaders || typeof parsed.extraHTTPHeaders !== "object" || Array.isArray(parsed.extraHTTPHeaders)) {
            throw new Error(`Invalid "extraHTTPHeaders" in ${resolvedPath}. Expected an object mapping header names to strings.`);
        }
        const headers = {};
        for (const [headerName, headerValue] of Object.entries(parsed.extraHTTPHeaders)) {
            headers[String(headerName).trim()] = String(headerValue);
        }
        normalized.extraHTTPHeaders = headers;
    }
    if (parsed.sweep !== undefined) {
        normalized.sweep =
            typeof parsed.sweep === "number" && Number.isInteger(parsed.sweep) && parsed.sweep > 0
                ? parsed.sweep
                : Boolean(parsed.sweep);
    }
    if (parsed.serve !== undefined) {
        normalized.serve = String(parsed.serve);
    }
    if (parsed.serveTimeout !== undefined) {
        normalized.serveTimeout = Number(parsed.serveTimeout);
    }
    if (parsed.discover !== undefined) {
        normalized.discover =
            typeof parsed.discover === "number" && Number.isInteger(parsed.discover) && parsed.discover > 0
                ? parsed.discover
                : Boolean(parsed.discover);
    }
    if (parsed.projectDir !== undefined) {
        normalized.projectDir = parsed.projectDir ? path.resolve(baseDirectory, String(parsed.projectDir)) : "";
    }
    if (parsed.deep !== undefined) normalized.deep = Boolean(parsed.deep);
    if (parsed.probeInputs !== undefined) normalized.probeInputs = Boolean(parsed.probeInputs);
    if (parsed.pixelContrast !== undefined) {
        normalized.pixelContrast = Boolean(parsed.pixelContrast);
    }
    if (parsed.vlmHandoff !== undefined) {
        normalized.vlmHandoff = Boolean(parsed.vlmHandoff);
    }
    if (parsed.format !== undefined) {
        const formatKey = String(parsed.format).trim().toLowerCase();
        if (!["text", "agent", "json", "github", "sarif"].includes(formatKey)) {
            throw new Error(`Invalid "format" "${parsed.format}" in ${resolvedPath}. Expected text, agent, json, github, or sarif.`);
        }
        normalized.format = formatKey;
    }
    if (parsed.daemon !== undefined) {
        normalized.daemon = Boolean(parsed.daemon);
    }
    normalized.ignoreRules = dedupeStrings([parsed.ignoreRules, ignoreObject?.rules]);
    normalized.ignoreUrls = dedupeStrings([parsed.ignoreUrls, ignoreObject?.urls]);
    return normalized;
}

export function mergeConfigWithCli(configOptions, cliOptions, providedFlags = new Set()) {
    const defaults = createDefaultOptions();
    delete defaults.browser;
    const presetName = providedFlags.has("preset")
        ? cliOptions.preset
        : configOptions.preset || "";
    const presetValues = presetName && PROBE_PRESETS[presetName] ? PROBE_PRESETS[presetName] : {};

    const pick = (key) => {
        if (providedFlags.has(key)) {
            return cliOptions[key];
        }
        if (configOptions[key] !== undefined) {
            return configOptions[key];
        }
        if (presetValues[key] !== undefined) {
            return presetValues[key];
        }
        return defaults[key];
    };

    const targets = providedFlags.has("targets")
        ? cliOptions.targets
        : configOptions.targets || [];
    const firstUrlTarget = targets.find((target) => target.url);
    const firstFileTarget = targets.find((target) => target.file);

    return {
        ...defaults,
        configPath: configOptions.configPath || "",
        noConfig: cliOptions.noConfig,
        preset: presetName,
        targets,
        url: firstUrlTarget ? firstUrlTarget.url : "",
        file: firstFileTarget ? firstFileTarget.file : "",
        viewports: pick("viewports"),
        crawl: pick("crawl"),
        maxStates: pick("maxStates"),
        readyExpression: pick("readyExpression"),
        waitMilliseconds: pick("waitMilliseconds"),
        screenshotsDirectory: pick("screenshotsDirectory"),
        noScreenshots: pick("noScreenshots"),
        proofDirectory: pick("proofDirectory"),
        themes: pick("themes"),
        dpr: pick("dpr"),
        beforePath: pick("beforePath"),
        strictWarnings: pick("strictWarnings"),
        slopCopy: pick("slopCopy"),
        inferDesign: pick("inferDesign"),
        textLoad: pick("textLoad"),
        a11y: pick("a11y"),
        stress: pick("stress"),
        baselinePath: pick("baselinePath"),
        saveBaselinePath: pick("saveBaselinePath"),
        storageStatePath: pick("storageStatePath"),
        extraHTTPHeaders: {
            ...(configOptions.extraHTTPHeaders || {}),
            ...(cliOptions.extraHTTPHeaders || {}),
        },
        sweep: pick("sweep"),
        serve: pick("serve"),
        serveTimeout: pick("serveTimeout"),
        discover: pick("discover"),
        noReceipt: Boolean(cliOptions.noReceipt),
        projectDir: pick("projectDir"),
        deep: pick("deep"),
        probeInputs: pick("probeInputs"),
        pixelContrast: pick("pixelContrast"),
        vlmHandoff: pick("vlmHandoff"),
        ignoreRules: dedupeStrings([configOptions.ignoreRules, cliOptions.ignoreRules]),
        ignoreUrls: dedupeStrings([configOptions.ignoreUrls, cliOptions.ignoreUrls]),
        format: providedFlags.has("format")
            ? cliOptions.format
            : configOptions.format !== undefined
              ? configOptions.format
              : defaults.format,
        daemon: providedFlags.has("daemon")
            ? cliOptions.daemon
            : configOptions.daemon !== undefined
              ? configOptions.daemon
              : defaults.daemon,
        asJson:
            (providedFlags.has("format") ? cliOptions.format : configOptions.format || defaults.format) === "json" ||
            cliOptions.asJson,
        help: cliOptions.help,
        version: cliOptions.version,
    };
}
