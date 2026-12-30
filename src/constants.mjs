export const VIEWPORT_PRESETS = Object.freeze({
    // Keep isMobile false across presets: Chromium mobile mode auto-expands window.innerWidth on overflow,
    // hiding real horizontal-overflow bugs. hasTouch alone triggers (pointer: coarse) and (hover: none).
    "desktop-xl": { name: "desktop-1920x1080", width: 1920, height: 1080, touch: false, isMobile: false },
    "desktop-lg": { name: "desktop-1440x900", width: 1440, height: 900, touch: false, isMobile: false },
    desktop: { name: "desktop-1280x720", width: 1280, height: 720, touch: false, isMobile: false },
    tablet: { name: "tablet-768x1024", width: 768, height: 1024, touch: true, isMobile: false },
    "tablet-landscape": { name: "tablet-1024x768", width: 1024, height: 768, touch: true, isMobile: false },
    narrow: { name: "narrow-720x720", width: 720, height: 720, touch: false, isMobile: false },
    mobile: { name: "mobile-390x844", width: 390, height: 844, touch: true, isMobile: false },
    reflow: { name: "reflow-320x568", width: 320, height: 568, touch: true, isMobile: false },
});

export const PROBE_PRESETS = Object.freeze({
    default: Object.freeze({
        viewports: [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.mobile],
        crawl: true,
        maxStates: 8,
        strictWarnings: false,
    }),
    responsive: Object.freeze({
        viewports: [
            VIEWPORT_PRESETS["desktop-lg"],
            VIEWPORT_PRESETS["desktop-xl"],
            VIEWPORT_PRESETS.tablet,
            VIEWPORT_PRESETS.mobile,
            VIEWPORT_PRESETS.reflow,
        ],
        crawl: true,
        maxStates: 8,
        strictWarnings: false,
    }),
    app: Object.freeze({
        viewports: [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.narrow, VIEWPORT_PRESETS.mobile],
        crawl: true,
        maxStates: 10,
        strictWarnings: false,
    }),
    landing: Object.freeze({
        viewports: [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.mobile],
        crawl: true,
        maxStates: 6,
        strictWarnings: false,
        slopCopy: true,
    }),
    strict: Object.freeze({
        viewports: [VIEWPORT_PRESETS.desktop, VIEWPORT_PRESETS.mobile],
        crawl: true,
        maxStates: 8,
        strictWarnings: true,
    }),
});

export const MIME_TYPES = Object.freeze({
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".wasm": "application/wasm",
});

export const DANGEROUS_LABEL_PATTERN =
    /\b(delete|remove|destroy|reset|clear all|logout|log out|sign out|pay|purchase|buy|checkout|submit|send|publish|deploy|kill|close window|uninstall|erase|wipe|format|choose\s+folder|pick\s+folder|select\s+folder|open\s+folder|browse|upload|attach\s+file)\b/i;

export function parseViewportToken(token) {
    if (typeof token !== "string") {
        throw new Error(`Invalid viewport "${token}". Use WxH (for example 1280x720) or preset (desktop, narrow, mobile, reflow).`);
    }
    const cleaned = token.trim().toLowerCase();
    if (cleaned === "reflow-320") {
        return { ...VIEWPORT_PRESETS.reflow };
    }
    if (VIEWPORT_PRESETS[cleaned]) {
        return { ...VIEWPORT_PRESETS[cleaned] };
    }
    const match = /^(\d+)x(\d+)$/.exec(cleaned);
    if (!match) {
        throw new Error(`Invalid viewport "${token}". Use WxH (for example 1280x720) or preset (desktop, narrow, mobile, reflow).`);
    }
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (width <= 0 || height <= 0) {
        throw new Error(`Invalid viewport "${token}". Width and height must be positive integers.`);
    }
    return {
        name: `${width}x${height}`,
        width,
        height,
        touch: width <= 820,
        isMobile: false,
    };
}

function normalizeViewportEntry(entry) {
    if (typeof entry === "string") {
        return parseViewportToken(entry);
    }
    if (!entry || typeof entry !== "object") {
        throw new Error(`Invalid viewport "${entry}". Expected a preset name, WxH string, or { width, height } object.`);
    }
    const width = Number(entry.width);
    const height = Number(entry.height);
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
        throw new Error(`Invalid viewport dimensions (${entry.width}x${entry.height}). Width and height must be positive integers.`);
    }
    return {
        name: typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : `${width}x${height}`,
        width,
        height,
        touch: entry.touch !== undefined ? Boolean(entry.touch) : width <= 820,
        isMobile: false,
    };
}

function normalizeStringList(input, fieldName) {
    if (input === undefined || input === null) {
        return [];
    }
    if (!Array.isArray(input)) {
        throw new Error(`Invalid ${fieldName}. Expected an array of strings.`);
    }
    const seen = new Set();
    const cleaned = [];
    for (const item of input) {
        if (typeof item !== "string") {
            throw new Error(`Invalid entry in ${fieldName}: "${item}". Expected a string.`);
        }
        const trimmed = item.trim();
        if (trimmed && !seen.has(trimmed)) {
            seen.add(trimmed);
            cleaned.push(trimmed);
        }
    }
    return cleaned;
}

export function createDefaultOptions() {
    return {
        url: "",
        file: "",
        targets: [],
        preset: "",
        configPath: "",
        noConfig: false,
        viewports: [{ ...VIEWPORT_PRESETS.desktop }, { ...VIEWPORT_PRESETS.mobile }],
        crawl: true,
        maxStates: 8,
        readyExpression: "",
        waitMilliseconds: 0,
        screenshotsDirectory: "",
        noScreenshots: false,
        proofDirectory: "",
        themes: ["light", "dark"],
        dpr: null,
        beforePath: "",
        strictWarnings: false,
        slopCopy: false,
        inferDesign: false,
        textLoad: false,
        a11y: false,
        stress: false,
        baselinePath: "",
        saveBaselinePath: "",
        storageStatePath: "",
        extraHTTPHeaders: {},
        sweep: false,
        serve: "",
        serveTimeout: 30000,
        discover: false,
        projectDir: "",
        deep: false,
        probeInputs: false,
        pixelContrast: true,
        vlmHandoff: false,
        tasteBankDir: "",
        ignoreRules: [],
        ignoreUrls: [],
        format: "text",
        daemon: false,
        asJson: false,
        help: false,
        version: false,
        browser: null,
    };
}

export function normalizeProbeOptions(rawOptions = {}) {
    const defaults = createDefaultOptions();
    const presetName = typeof rawOptions.preset === "string" ? rawOptions.preset.trim().toLowerCase() : "";
    let presetValues = {};
    if (presetName) {
        if (!PROBE_PRESETS[presetName]) {
            throw new Error(
                `Invalid preset "${rawOptions.preset}". Valid presets: ${Object.keys(PROBE_PRESETS).join(", ")}.`
            );
        }
        presetValues = PROBE_PRESETS[presetName];
    }

    const viewportsInput =
        rawOptions.viewports !== undefined
            ? rawOptions.viewports
            : presetValues.viewports !== undefined
              ? presetValues.viewports
              : defaults.viewports;
    if (!Array.isArray(viewportsInput) || viewportsInput.length === 0) {
        throw new Error("At least one viewport is required. Use WxH (for example 1280x720) or preset (desktop, narrow, mobile, reflow).");
    }
    const viewports = viewportsInput.map(normalizeViewportEntry);

    const maxStates =
        rawOptions.maxStates !== undefined
            ? rawOptions.maxStates
            : presetValues.maxStates !== undefined
              ? presetValues.maxStates
              : defaults.maxStates;
    if (typeof maxStates !== "number" || !Number.isInteger(maxStates) || maxStates < 0) {
        throw new Error(`Invalid maxStates "${maxStates}". Expected a non-negative integer.`);
    }

    const waitMilliseconds = rawOptions.waitMilliseconds === undefined ? defaults.waitMilliseconds : rawOptions.waitMilliseconds;
    if (typeof waitMilliseconds !== "number" || !Number.isFinite(waitMilliseconds) || waitMilliseconds < 0) {
        throw new Error(`Invalid waitMilliseconds "${waitMilliseconds}". Expected a non-negative number.`);
    }

    const crawl =
        rawOptions.crawl !== undefined
            ? Boolean(rawOptions.crawl)
            : presetValues.crawl !== undefined
              ? Boolean(presetValues.crawl)
              : defaults.crawl;
    const strictWarnings =
        rawOptions.strictWarnings !== undefined
            ? Boolean(rawOptions.strictWarnings)
            : presetValues.strictWarnings !== undefined
              ? Boolean(presetValues.strictWarnings)
              : defaults.strictWarnings;
    const slopCopy =
        rawOptions.slopCopy !== undefined
            ? Boolean(rawOptions.slopCopy)
            : presetValues.slopCopy !== undefined
              ? Boolean(presetValues.slopCopy)
              : defaults.slopCopy;

    let dpr = null;
    if (rawOptions.dpr !== undefined && rawOptions.dpr !== null && rawOptions.dpr !== "") {
        const parsedDpr = Number(rawOptions.dpr);
        if (!Number.isFinite(parsedDpr) || parsedDpr < 1 || parsedDpr > 3) {
            throw new Error(`Invalid dpr "${rawOptions.dpr}". Expected a number between 1 and 3.`);
        }
        dpr = parsedDpr;
    }

    let themes = defaults.themes.slice();
    if (rawOptions.themes !== undefined) {
        if (!Array.isArray(rawOptions.themes) || rawOptions.themes.length === 0) {
            throw new Error('Invalid themes. Expected a non-empty array containing "light" and/or "dark".');
        }
        const cleanedThemes = [];
        for (const item of rawOptions.themes) {
            const themeKey = String(item || "").trim().toLowerCase();
            if (themeKey !== "light" && themeKey !== "dark") {
                throw new Error(`Invalid theme "${item}". Valid themes: light, dark.`);
            }
            if (!cleanedThemes.includes(themeKey)) {
                cleanedThemes.push(themeKey);
            }
        }
        themes = cleanedThemes;
    }

    return {
        url: rawOptions.url === undefined ? defaults.url : String(rawOptions.url),
        file: rawOptions.file === undefined ? defaults.file : String(rawOptions.file),
        targets: Array.isArray(rawOptions.targets) ? rawOptions.targets : [],
        preset: presetName,
        configPath: rawOptions.configPath === undefined ? defaults.configPath : String(rawOptions.configPath),
        noConfig: rawOptions.noConfig === undefined ? defaults.noConfig : Boolean(rawOptions.noConfig),
        viewports,
        crawl,
        maxStates,
        readyExpression: rawOptions.readyExpression === undefined ? defaults.readyExpression : String(rawOptions.readyExpression),
        waitMilliseconds,
        screenshotsDirectory: rawOptions.screenshotsDirectory === undefined ? defaults.screenshotsDirectory : String(rawOptions.screenshotsDirectory),
        noScreenshots: rawOptions.noScreenshots === undefined ? defaults.noScreenshots : Boolean(rawOptions.noScreenshots),
        proofDirectory: rawOptions.proofDirectory === undefined ? defaults.proofDirectory : String(rawOptions.proofDirectory),
        themes,
        dpr,
        beforePath: rawOptions.beforePath === undefined ? defaults.beforePath : String(rawOptions.beforePath),
        strictWarnings,
        slopCopy,
        inferDesign: Boolean(rawOptions.inferDesign),
        textLoad: Boolean(rawOptions.textLoad),
        a11y: rawOptions.a11y === undefined ? defaults.a11y : Boolean(rawOptions.a11y),
        stress: rawOptions.stress === undefined ? defaults.stress : Boolean(rawOptions.stress),
        baselinePath: rawOptions.baselinePath === undefined ? defaults.baselinePath : String(rawOptions.baselinePath),
        saveBaselinePath: rawOptions.saveBaselinePath === undefined ? defaults.saveBaselinePath : String(rawOptions.saveBaselinePath),
        storageStatePath: rawOptions.storageStatePath === undefined ? defaults.storageStatePath : String(rawOptions.storageStatePath),
        extraHTTPHeaders:
            rawOptions.extraHTTPHeaders && typeof rawOptions.extraHTTPHeaders === "object" && !Array.isArray(rawOptions.extraHTTPHeaders)
                ? { ...rawOptions.extraHTTPHeaders }
                : {},
        sweep:
            rawOptions.sweep === undefined || rawOptions.sweep === false
                ? false
                : typeof rawOptions.sweep === "number" && Number.isInteger(rawOptions.sweep) && rawOptions.sweep > 0
                  ? rawOptions.sweep
                  : 6,
        serve: rawOptions.serve === undefined ? defaults.serve : String(rawOptions.serve),
        serveTimeout:
            typeof rawOptions.serveTimeout === "number" && Number.isFinite(rawOptions.serveTimeout) && rawOptions.serveTimeout > 0
                ? rawOptions.serveTimeout
                : defaults.serveTimeout,
        discover:
            rawOptions.discover === undefined || rawOptions.discover === false
                ? false
                : typeof rawOptions.discover === "number" && Number.isInteger(rawOptions.discover) && rawOptions.discover > 0
                  ? rawOptions.discover
                  : 10,
        noReceipt: Boolean(rawOptions.noReceipt),
        projectDir: rawOptions.projectDir === undefined ? defaults.projectDir : String(rawOptions.projectDir),
        deep: Boolean(rawOptions.deep),
        probeInputs: Boolean(rawOptions.probeInputs),
        pixelContrast: rawOptions.pixelContrast === undefined ? defaults.pixelContrast : Boolean(rawOptions.pixelContrast),
        vlmHandoff: rawOptions.vlmHandoff === undefined ? defaults.vlmHandoff : Boolean(rawOptions.vlmHandoff),
        tasteBankDir: rawOptions.tasteBankDir === undefined ? defaults.tasteBankDir : String(rawOptions.tasteBankDir),
        ignoreRules: normalizeStringList(rawOptions.ignoreRules, "ignoreRules"),
        ignoreUrls: normalizeStringList(rawOptions.ignoreUrls, "ignoreUrls"),
        format: rawOptions.format || (rawOptions.asJson ? "json" : defaults.format),
        daemon: rawOptions.daemon === undefined ? defaults.daemon : Boolean(rawOptions.daemon),
        asJson: rawOptions.asJson === undefined ? defaults.asJson : Boolean(rawOptions.asJson),
        help: rawOptions.help === undefined ? defaults.help : Boolean(rawOptions.help),
        version: rawOptions.version === undefined ? defaults.version : Boolean(rawOptions.version),
        browser: rawOptions.browser || null,
        onProgress: typeof rawOptions.onProgress === "function" ? rawOptions.onProgress : null,
    };
}
