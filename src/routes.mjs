import fs from "node:fs";
import path from "node:path";
import { DANGEROUS_LABEL_PATTERN } from "./constants.mjs";

const PAGE_FILE_PATTERN = /^(?:page|\+page)\.(?:[mc]?[jt]sx?|astro|vue|svelte|mdx?|html)$/i;
const ROUTE_FILE_PATTERN = /\.(?:[mc]?[jt]sx?|astro|vue|svelte|mdx?|html)$/i;
const SKIP_ASSET_PATTERN = /\.(?:png|jpe?g|webp|gif|svg|ico|pdf|zip|tar|gz|mp4|webm|mp3|woff2?|css|js|mjs|json|xml|txt)$/i;
const LOGIN_PATH_PATTERN = /\/(?:login|signin|sign-in|log-in|auth\/(?:login|signin)|sso)(?:\/|$|\?|#)/i;

function normalizeRoutePath(rawRoute) {
    let route = String(rawRoute || "/").trim();
    if (!route.startsWith("/")) {
        route = `/${route}`;
    }
    route = route.replace(/\/+/g, "/");
    if (route.length > 1 && route.endsWith("/")) {
        route = route.slice(0, -1);
    }
    return route || "/";
}

function hasDynamicSegment(segments) {
    return segments.some(
        (segment) =>
            segment.includes("[") ||
            segment.includes("]") ||
            segment.startsWith(":") ||
            segment.startsWith("$") ||
            segment.startsWith("_") ||
            segment.startsWith("+")
    );
}

function scanDirectoryRecursive(rootDir, currentDir, results, mode) {
    let entries;
    try {
        entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
        return;
    }
    for (const entry of entries) {
        const name = entry.name;
        if (name === "node_modules" || name === ".next" || name === "dist" || name === "build" || name.startsWith(".")) {
            continue;
        }
        const fullPath = path.join(currentDir, name);
        if (entry.isDirectory()) {
            if (name === "api" || name.startsWith("_") || name.includes("[")) {
                continue;
            }
            scanDirectoryRecursive(rootDir, fullPath, results, mode);
            continue;
        }
        if (!entry.isFile()) {
            continue;
        }

        const relativePath = path.relative(rootDir, fullPath).replace(/\\/g, "/");
        const parts = relativePath.split("/");
        const fileName = parts.pop() || "";
        const filteredFolders = parts.filter((segment) => !(segment.startsWith("(") && segment.endsWith(")")));
        if (hasDynamicSegment(filteredFolders)) {
            continue;
        }

        if (mode === "next-app") {
            if (!PAGE_FILE_PATTERN.test(fileName)) {
                continue;
            }
            results.add(normalizeRoutePath(filteredFolders.join("/")));
        } else if (mode === "sveltekit") {
            if (!/^\+page\.(?:svelte|mdx?|js|ts)$/i.test(fileName)) {
                continue;
            }
            results.add(normalizeRoutePath(filteredFolders.join("/")));
        } else if (mode === "pages") {
            if (!ROUTE_FILE_PATTERN.test(fileName) || fileName.startsWith("_") || fileName.startsWith("+") || fileName.includes("[")) {
                continue;
            }
            if (/\.test\.|\.spec\.|\.d\.ts$/i.test(fileName)) {
                continue;
            }
            const baseName = fileName.replace(ROUTE_FILE_PATTERN, "");
            if (baseName.toLowerCase() === "404" || baseName.toLowerCase() === "500") {
                continue;
            }
            const routeSegments = baseName.toLowerCase() === "index" ? filteredFolders : [...filteredFolders, baseName];
            results.add(normalizeRoutePath(routeSegments.join("/")));
        }
    }
}

export function discoverFrameworkRoutes(projectDir) {
    if (!projectDir) {
        return [];
    }
    const resolvedRoot = path.resolve(projectDir);
    if (!fs.existsSync(resolvedRoot)) {
        return [];
    }

    const routes = new Set();
    const candidates = [
        { dir: path.join(resolvedRoot, "app"), mode: "next-app" },
        { dir: path.join(resolvedRoot, "src", "app"), mode: "next-app" },
        { dir: path.join(resolvedRoot, "src", "routes"), mode: "sveltekit" },
        { dir: path.join(resolvedRoot, "pages"), mode: "pages" },
        { dir: path.join(resolvedRoot, "src", "pages"), mode: "pages" },
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate.dir) && fs.statSync(candidate.dir).isDirectory()) {
            scanDirectoryRecursive(candidate.dir, candidate.dir, routes, candidate.mode);
        }
    }

    return Array.from(routes).sort((first, second) => {
        if (first === "/") return -1;
        if (second === "/") return 1;
        return first.localeCompare(second);
    });
}

function extractLocValues(xmlText) {
    const urls = [];
    const pattern = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
    let match;
    while ((match = pattern.exec(xmlText)) !== null) {
        urls.push(match[1].replaceAll("&amp;", "&").trim());
    }
    return urls;
}

async function fetchTextWithTimeout(urlString, { extraHTTPHeaders = {}, timeoutMs = 3000 } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(urlString, {
            method: "GET",
            headers: extraHTTPHeaders,
            signal: controller.signal,
        });
        if (!response.ok) {
            return "";
        }
        return await response.text();
    } catch {
        return "";
    } finally {
        clearTimeout(timer);
    }
}

export async function discoverSitemapRoutes(baseUrl, { extraHTTPHeaders = {}, timeoutMs = 3000 } = {}) {
    let origin = "";
    try {
        origin = new URL(baseUrl).origin;
    } catch {
        return [];
    }
    const sitemapUrl = `${origin}/sitemap.xml`;
    const xml = await fetchTextWithTimeout(sitemapUrl, { extraHTTPHeaders, timeoutMs });
    if (!xml) {
        return [];
    }

    let rawLocations = extractLocValues(xml);
    if (/<sitemapindex\b/i.test(xml) && rawLocations.length > 0) {
        const nestedXml = await fetchTextWithTimeout(rawLocations[0], { extraHTTPHeaders, timeoutMs });
        if (nestedXml) {
            rawLocations = extractLocValues(nestedXml);
        }
    }

    const sameOrigin = [];
    const seen = new Set();
    for (const loc of rawLocations) {
        try {
            const parsed = new URL(loc);
            if (parsed.origin !== origin || SKIP_ASSET_PATTERN.test(parsed.pathname)) {
                continue;
            }
            const cleanUrl = `${parsed.origin}${parsed.pathname}${parsed.search}`;
            if (!seen.has(cleanUrl)) {
                seen.add(cleanUrl);
                sameOrigin.push(cleanUrl);
            }
        } catch {
            // Skip malformed sitemap loc values.
        }
    }
    return sameOrigin;
}

export async function detectLoginWall(page, requestedUrl = "", { hasStorageState = false } = {}) {
    if (hasStorageState) {
        return { isLoginWall: false, reason: "" };
    }
    const currentUrl = page.url() || "";
    try {
        const requestedPath = requestedUrl ? new URL(requestedUrl).pathname : "";
        const currentPath = currentUrl ? new URL(currentUrl).pathname : "";
        if (LOGIN_PATH_PATTERN.test(currentPath) && !LOGIN_PATH_PATTERN.test(requestedPath)) {
            return {
                isLoginWall: true,
                reason: `Redirected from ${requestedPath || requestedUrl} to auth page ${currentPath}`,
            };
        }
    } catch {
        // Ignore URL parsing errors on synthetic pages.
    }

    const hasVisiblePasswordForm = await page
        .evaluate(() => {
            const inputs = document.querySelectorAll('input[type="password"]');
            for (const input of inputs) {
                const style = window.getComputedStyle(input);
                const rect = input.getBoundingClientRect();
                if (style.display !== "none" && style.visibility !== "hidden" && rect.width > 40 && rect.height > 16) {
                    const form = input.closest("form");
                    const pageText = (document.body?.innerText || "").slice(0, 800);
                    if (form && /\b(sign in|log in|login|password|continue with|authenticate)\b/i.test(pageText)) {
                        return true;
                    }
                }
            }
            return false;
        })
        .catch(() => false);

    if (hasVisiblePasswordForm) {
        return {
            isLoginWall: true,
            reason: "Visible password login form detected without --storage-state auth",
        };
    }
    return { isLoginWall: false, reason: "" };
}

export async function discoverRoutes({
    baseUrl,
    projectDir = "",
    maxRoutes = 10,
    browser = null,
    storageStatePath = "",
    extraHTTPHeaders = {},
} = {}) {
    const parsedBase = new URL(baseUrl);
    const origin = parsedBase.origin;
    const cap = Math.max(1, Number(maxRoutes) || 10);

    const seen = new Set();
    const urls = [];
    const addCandidate = (rawUrl) => {
        if (urls.length >= cap) {
            return;
        }
        try {
            const parsed = new URL(rawUrl, origin);
            if (parsed.origin !== origin) {
                return;
            }
            if (!["http:", "https:"].includes(parsed.protocol)) {
                return;
            }
            if (SKIP_ASSET_PATTERN.test(parsed.pathname)) {
                return;
            }
            const key = `${parsed.origin}${parsed.pathname}${parsed.search}`.replace(/\/$/, "") || origin;
            if (seen.has(key)) {
                return;
            }
            seen.add(key);
            urls.push(`${parsed.origin}${parsed.pathname}${parsed.search}`);
        } catch {
            // Skip invalid URLs.
        }
    };

    addCandidate(baseUrl);

    const sitemapUrls = await discoverSitemapRoutes(baseUrl, { extraHTTPHeaders });
    for (const sitemapUrl of sitemapUrls) {
        addCandidate(sitemapUrl);
    }

    const frameworkPaths = discoverFrameworkRoutes(projectDir);
    for (const routePath of frameworkPaths) {
        addCandidate(`${origin}${routePath}`);
    }

    const loginWallRoutes = [];
    if (browser && urls.length < cap) {
        const contextOptions = { viewport: { width: 1280, height: 720 } };
        if (storageStatePath) {
            contextOptions.storageState = storageStatePath;
        }
        if (extraHTTPHeaders && Object.keys(extraHTTPHeaders).length > 0) {
            contextOptions.extraHTTPHeaders = extraHTTPHeaders;
        }
        const context = await browser.newContext(contextOptions);
        try {
            const page = await context.newPage();
            await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
            const wall = await detectLoginWall(page, baseUrl, { hasStorageState: Boolean(storageStatePath) });
            if (wall.isLoginWall) {
                loginWallRoutes.push({ url: baseUrl, reason: wall.reason });
            }
            const links = await page
                .evaluate(() => {
                    const items = [];
                    for (const anchor of document.querySelectorAll("a[href]")) {
                        const rect = anchor.getBoundingClientRect();
                        if (rect.width <= 0 || rect.height <= 0) {
                            continue;
                        }
                        items.push({
                            href: anchor.getAttribute("href") || "",
                            label: (anchor.textContent || anchor.getAttribute("aria-label") || "").trim(),
                        });
                    }
                    return items;
                })
                .catch(() => []);
            for (const link of links) {
                if (!link.href || link.href.startsWith("#") || /^(mailto:|tel:|javascript:)/i.test(link.href)) {
                    continue;
                }
                if (link.label && DANGEROUS_LABEL_PATTERN.test(link.label)) {
                    continue;
                }
                addCandidate(link.href);
            }
        } catch {
            // Keep discovered routes from sitemap/framework even if crawl fails.
        } finally {
            await context.close();
        }
    }

    return {
        origin,
        routes: urls,
        frameworkRoutesCount: frameworkPaths.length,
        sitemapRoutesCount: sitemapUrls.length,
        loginWallRoutes,
    };
}
