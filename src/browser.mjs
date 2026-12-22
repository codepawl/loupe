import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SYSTEM_BROWSER_PATHS = Object.freeze({
    linux: [
        "/usr/bin/google-chrome",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/snap/bin/chromium",
    ],
    darwin: [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ],
});

export function collectSearchRoots(startDirectory) {
    const roots = [PACKAGE_ROOT];
    let current = path.resolve(startDirectory);
    for (let depth = 0; depth < 6; depth += 1) {
        if (!roots.includes(current)) {
            roots.push(current);
        }
        const parent = path.dirname(current);
        if (parent === current) {
            break;
        }
        current = parent;
    }
    return roots;
}

export function loadPlaywright(searchRoots) {
    const packageNames = ["playwright-core", "playwright"];
    for (const root of searchRoots) {
        const packageJsonPath = path.join(root, "package.json");
        if (!fs.existsSync(packageJsonPath)) {
            continue;
        }
        const localRequire = createRequire(packageJsonPath);
        for (const packageName of packageNames) {
            try {
                return localRequire(packageName);
            } catch {
                // try next candidate
            }
        }
    }
    throw new Error(
        "Playwright is not installed. Run `pnpm install` (or `npm install`) inside loupe or install playwright-core in your project."
    );
}

function hasBundledChromium(playwright) {
    try {
        const executablePath = playwright.chromium.executablePath();
        return Boolean(executablePath && fs.existsSync(executablePath));
    } catch {
        return false;
    }
}

function buildLaunchAttempts(playwright, launchArgs) {
    const attempts = [];
    if (hasBundledChromium(playwright)) {
        attempts.push({ headless: true, args: launchArgs });
    }
    attempts.push({ channel: "chrome", headless: true, args: launchArgs });
    attempts.push({ channel: "msedge", headless: true, args: launchArgs });
    const platformPaths = SYSTEM_BROWSER_PATHS[process.platform] || [];
    for (const candidatePath of platformPaths) {
        if (fs.existsSync(candidatePath)) {
            attempts.push({ executablePath: candidatePath, headless: true, args: launchArgs });
        }
    }
    return attempts;
}

function formatLaunchFailure(lastError) {
    const firstLine = lastError ? String(lastError.message || lastError).split("\n")[0] : "";
    const detail = firstLine ? ` (${firstLine})` : "";
    return `Could not launch a Chromium browser${detail}. Install Chromium via \`npx playwright-core install chromium\`, install Google Chrome or Microsoft Edge, or set LOUPE_CHROME_PATH.`;
}

export async function launchBrowser(playwright) {
    const launchArgs = ["--disable-audio-output"];
    const configuredChromePath = process.env.LOUPE_CHROME_PATH || process.env.UI_PROBE_CHROME_PATH;
    if (configuredChromePath) {
        if (!fs.existsSync(configuredChromePath)) {
            throw new Error(`Configured browser path does not exist: ${configuredChromePath}`);
        }
        return playwright.chromium.launch({
            executablePath: configuredChromePath,
            headless: true,
            args: launchArgs,
        });
    }
    const attempts = buildLaunchAttempts(playwright, launchArgs);
    let lastError = null;
    for (const options of attempts) {
        try {
            return await playwright.chromium.launch(options);
        } catch (error) {
            lastError = error;
            const message = String(error?.message || error);
            if (!/Executable doesn't exist|chromium_headless_shell|Failed to launch|channel/i.test(message)) {
                throw error;
            }
        }
    }
    throw new Error(formatLaunchFailure(lastError));
}
