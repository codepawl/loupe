import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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
        "Playwright is not installed. Run `pnpm install` inside loupe or install playwright-core in your project."
    );
}

export async function launchBrowser(playwright) {
    const launchArgs = ["--disable-audio-output"];
    const configuredChromePath = process.env.LOUPE_CHROME_PATH || process.env.UI_PROBE_CHROME_PATH;
    if (configuredChromePath && fs.existsSync(configuredChromePath)) {
        return playwright.chromium.launch({
            executablePath: configuredChromePath,
            headless: true,
            args: launchArgs,
        });
    }
    const attempts = [
        { headless: true, args: launchArgs },
        { channel: "chrome", headless: true, args: launchArgs },
        { channel: "msedge", headless: true, args: launchArgs },
    ];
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
    throw lastError || new Error("Could not launch Chromium, Chrome, or Edge.");
}
