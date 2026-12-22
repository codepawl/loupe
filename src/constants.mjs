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
