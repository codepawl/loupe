import fs from "node:fs";
import path from "node:path";
import { runProbeBatch } from "./probe.mjs";
import { startStaticDirectoryServer } from "./server.mjs";

function matchesStoryFilter(story, filterPattern) {
    if (!filterPattern) {
        return true;
    }
    const text = `${story.id} ${story.title || ""} ${story.name || ""}`.toLowerCase();
    const cleaned = String(filterPattern).trim().toLowerCase();
    if (!cleaned) {
        return true;
    }
    if (cleaned.includes("*")) {
        const escaped = cleaned.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
        return new RegExp(escaped, "i").test(text);
    }
    return text.includes(cleaned);
}

export async function discoverStorybookStories(baseUrl, { filter = "", limit = 20, extraHTTPHeaders = {} } = {}) {
    const cleanBase = String(baseUrl || "").replace(/\/+$/, "");
    const maxStories = Math.max(1, Number(limit) || 20);
    let manifest = null;

    for (const candidateFile of ["index.json", "stories.json"]) {
        try {
            const response = await fetch(`${cleanBase}/${candidateFile}`, {
                method: "GET",
                headers: extraHTTPHeaders,
            });
            if (!response.ok) {
                continue;
            }
            const parsed = await response.json();
            if (parsed && (parsed.entries || parsed.stories)) {
                manifest = parsed;
                break;
            }
        } catch {
            // Try next Storybook index file name.
        }
    }

    if (!manifest) {
        throw new Error(`No Storybook index.json or stories.json found at ${cleanBase}.`);
    }

    const rawMap = manifest.entries || manifest.stories || {};
    const stories = [];
    for (const [entryId, entry] of Object.entries(rawMap)) {
        if (!entry || typeof entry !== "object") {
            continue;
        }
        if (entry.type && entry.type !== "story") {
            continue;
        }
        const id = entry.id || entryId;
        const story = {
            id,
            title: entry.title || "",
            name: entry.name || id,
            url: `${cleanBase}/iframe.html?id=${encodeURIComponent(id)}&viewMode=story`,
        };
        if (!matchesStoryFilter(story, filter)) {
            continue;
        }
        stories.push(story);
        if (stories.length >= maxStories) {
            break;
        }
    }
    return stories;
}

export async function runStorybookProbe({ target, filter = "", limit = 20, probeOptions = {} } = {}) {
    if (!target || typeof target !== "string") {
        throw new Error("Pass a Storybook URL or built directory (for example storybook-static).");
    }

    let staticServer = null;
    let baseUrl = target;
    try {
        if (!/^https?:\/\//i.test(target)) {
            const resolvedDir = path.resolve(target);
            if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
                throw new Error(`Storybook directory not found: ${resolvedDir}`);
            }
            staticServer = await startStaticDirectoryServer(resolvedDir);
            baseUrl = staticServer.url;
        }

        const stories = await discoverStorybookStories(baseUrl, {
            filter,
            limit,
            extraHTTPHeaders: probeOptions.extraHTTPHeaders || {},
        });
        if (stories.length === 0) {
            throw new Error(`No matching Storybook stories found at ${baseUrl}${filter ? ` (filter: "${filter}")` : ""}.`);
        }

        const targets = stories.map((story) => ({ url: story.url }));
        const batchResult = await runProbeBatch(targets, {
            ...probeOptions,
            crawl: probeOptions.crawl !== undefined ? probeOptions.crawl : false,
        });
        return {
            ...batchResult,
            stories,
        };
    } finally {
        if (staticServer) {
            staticServer.close();
        }
    }
}
