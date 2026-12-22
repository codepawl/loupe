export const VIEWPORT_PRESETS = Object.freeze({
    desktop: { name: "desktop-1280x720", width: 1280, height: 720 },
    narrow: { name: "narrow-720x720", width: 720, height: 720 },
    mobile: { name: "mobile-390x844", width: 390, height: 844 },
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
        throw new Error(`Invalid viewport "${token}". Use WxH (for example 1280x720) or preset (desktop, narrow, mobile).`);
    }
    const cleaned = token.trim().toLowerCase();
    if (VIEWPORT_PRESETS[cleaned]) {
        return { ...VIEWPORT_PRESETS[cleaned] };
    }
    const match = /^(\d+)x(\d+)$/.exec(cleaned);
    if (!match) {
        throw new Error(`Invalid viewport "${token}". Use WxH (for example 1280x720) or preset (desktop, narrow, mobile).`);
    }
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (width <= 0 || height <= 0) {
        throw new Error(`Invalid viewport "${token}". Width and height must be positive integers.`);
    }
    return { name: `${width}x${height}`, width, height };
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
    };
}

export function createDefaultOptions() {
    return {
        url: "",
        file: "",
        viewports: [{ ...VIEWPORT_PRESETS.desktop }, { ...VIEWPORT_PRESETS.mobile }],
        crawl: true,
        maxStates: 8,
        readyExpression: "",
        waitMilliseconds: 0,
        screenshotsDirectory: "",
        noScreenshots: false,
        strictWarnings: false,
        asJson: false,
        help: false,
        version: false,
        browser: null,
    };
}

export function normalizeProbeOptions(rawOptions = {}) {
    const defaults = createDefaultOptions();
    const viewportsInput = rawOptions.viewports === undefined ? defaults.viewports : rawOptions.viewports;
    if (!Array.isArray(viewportsInput) || viewportsInput.length === 0) {
        throw new Error("At least one viewport is required. Use WxH (for example 1280x720) or preset (desktop, narrow, mobile).");
    }
    const viewports = viewportsInput.map(normalizeViewportEntry);

    const maxStates = rawOptions.maxStates === undefined ? defaults.maxStates : rawOptions.maxStates;
    if (typeof maxStates !== "number" || !Number.isInteger(maxStates) || maxStates < 0) {
        throw new Error(`Invalid maxStates "${maxStates}". Expected a non-negative integer.`);
    }

    const waitMilliseconds = rawOptions.waitMilliseconds === undefined ? defaults.waitMilliseconds : rawOptions.waitMilliseconds;
    if (typeof waitMilliseconds !== "number" || !Number.isFinite(waitMilliseconds) || waitMilliseconds < 0) {
        throw new Error(`Invalid waitMilliseconds "${waitMilliseconds}". Expected a non-negative number.`);
    }

    return {
        url: rawOptions.url === undefined ? defaults.url : String(rawOptions.url),
        file: rawOptions.file === undefined ? defaults.file : String(rawOptions.file),
        viewports,
        crawl: rawOptions.crawl === undefined ? defaults.crawl : Boolean(rawOptions.crawl),
        maxStates,
        readyExpression: rawOptions.readyExpression === undefined ? defaults.readyExpression : String(rawOptions.readyExpression),
        waitMilliseconds,
        screenshotsDirectory: rawOptions.screenshotsDirectory === undefined ? defaults.screenshotsDirectory : String(rawOptions.screenshotsDirectory),
        noScreenshots: rawOptions.noScreenshots === undefined ? defaults.noScreenshots : Boolean(rawOptions.noScreenshots),
        strictWarnings: rawOptions.strictWarnings === undefined ? defaults.strictWarnings : Boolean(rawOptions.strictWarnings),
        asJson: rawOptions.asJson === undefined ? defaults.asJson : Boolean(rawOptions.asJson),
        help: rawOptions.help === undefined ? defaults.help : Boolean(rawOptions.help),
        version: rawOptions.version === undefined ? defaults.version : Boolean(rawOptions.version),
        browser: rawOptions.browser || null,
        onProgress: typeof rawOptions.onProgress === "function" ? rawOptions.onProgress : null,
    };
}
