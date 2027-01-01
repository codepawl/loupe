import fs from "node:fs";
import path from "node:path";

const DEFAULT_DESKTOP_VIEWPORT = { name: "desktop-1440x900", width: 1440, height: 900, touch: false, isMobile: false };
const DEFAULT_TABLET_VIEWPORT = { name: "tablet-768x1024", width: 768, height: 1024, touch: true, isMobile: false };
const DEFAULT_MOBILE_VIEWPORT = { name: "mobile-390x844", width: 390, height: 844, touch: true, isMobile: true };

function clampDeviceScaleFactor(value) {
    if (value === null || value === undefined) {
        return 2;
    }
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) {
        return 2;
    }
    return Math.min(3, Math.max(1, parsed));
}

function resolveProofViewports(viewports) {
    const list = Array.isArray(viewports) ? viewports : [];
    const desktopCandidate = list.find((viewport) => viewport.width >= 1024);
    const tabletCandidate = list.find((viewport) => viewport.width >= 600 && viewport.width < 1024);
    const mobileCandidate = list.find((viewport) => viewport.width <= 480);
    return {
        desktop: desktopCandidate || DEFAULT_DESKTOP_VIEWPORT,
        tablet: tabletCandidate || DEFAULT_TABLET_VIEWPORT,
        mobile: mobileCandidate || DEFAULT_MOBILE_VIEWPORT,
    };
}

function imageFileToDataUrl(filePath) {
    const buffer = fs.readFileSync(filePath);
    const extension = path.extname(filePath).toLowerCase();
    const mimeType =
        extension === ".jpg" || extension === ".jpeg"
            ? "image/jpeg"
            : extension === ".webp"
              ? "image/webp"
              : "image/png";
    return `data:${mimeType};base64,${buffer.toString("base64")}`;
}

async function settleFrames(page) {
    await page.evaluate(
        () =>
            new Promise((resolve) => {
                requestAnimationFrame(() => requestAnimationFrame(resolve));
            })
    );
}

async function waitForImagesDecoded(page, timeoutMilliseconds = 4000) {
    await page
        .evaluate(async (timeoutMs) => {
            const viewportHeight = window.innerHeight || 900;
            const visibleImages = Array.from(document.querySelectorAll("img")).filter((image) => {
                const rect = image.getBoundingClientRect();
                return rect.width > 0 && rect.height > 0 && rect.top < viewportHeight * 1.25;
            });
            const waitSingle = (image) => {
                const loadPromise = image.complete
                    ? Promise.resolve()
                    : new Promise((resolve) => {
                          image.addEventListener("load", resolve, { once: true });
                          image.addEventListener("error", resolve, { once: true });
                      });
                return loadPromise.then(() =>
                    typeof image.decode === "function" ? image.decode().catch(() => {}) : undefined
                );
            };
            await Promise.race([
                Promise.all(visibleImages.map(waitSingle)),
                new Promise((resolve) => setTimeout(resolve, timeoutMs)),
            ]);
        }, timeoutMilliseconds)
        .catch(() => {});
}

async function waitForCssTransitions(page, timeoutMilliseconds = 650) {
    await page
        .evaluate(async (timeoutMs) => {
            if (typeof document.getAnimations !== "function") {
                return;
            }
            const transitions = document.getAnimations().filter((animation) => {
                return typeof CSSTransition !== "undefined" && animation instanceof CSSTransition;
            });
            if (transitions.length === 0) {
                return;
            }
            await Promise.race([
                Promise.all(transitions.map((animation) => animation.finished.catch(() => {}))),
                new Promise((resolve) => setTimeout(resolve, timeoutMs)),
            ]);
        }, timeoutMilliseconds)
        .catch(() => {});
    await settleFrames(page);
}

async function navigateSettled(page, targetUrl) {
    try {
        await page.goto(targetUrl, { waitUntil: "load", timeout: 25000 });
    } catch {
        await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
    }
}

async function applyTheme(page, theme) {
    await page.emulateMedia({ colorScheme: theme });
    const changed = await page.evaluate((targetTheme) => {
        function parseRgbAlpha(value) {
            const match = String(value || "").match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?/i);
            if (!match) {
                return null;
            }
            const red = Number(match[1]);
            const green = Number(match[2]);
            const blue = Number(match[3]);
            const alpha = match[4] === undefined ? 1 : Number(match[4]);
            if (![red, green, blue, alpha].every(Number.isFinite)) {
                return null;
            }
            return { red, green, blue, alpha };
        }

        function relativeLuminance(rgb) {
            const linear = [rgb.red, rgb.green, rgb.blue].map((channel) => {
                const normalized = channel / 255;
                return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
            });
            return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
        }

        function backgroundIsDark() {
            const candidates = [document.body, document.documentElement].filter(Boolean);
            for (const element of candidates) {
                const rgb = parseRgbAlpha(window.getComputedStyle(element).backgroundColor);
                if (rgb && rgb.alpha > 0.5) {
                    return relativeLuminance(rgb) < 0.35;
                }
            }
            return false;
        }

        const root = document.documentElement;
        const hasLockedInlineScheme = root.style && root.style.colorScheme && root.style.colorScheme !== targetTheme;
        if (hasLockedInlineScheme) {
            return false;
        }

        const currentThemeAttribute = root.dataset.theme;
        const canEditThemeAttribute =
            !currentThemeAttribute || currentThemeAttribute === "light" || currentThemeAttribute === "dark";
        const rootColorScheme = window.getComputedStyle(root).colorScheme || "";
        const bodyColorScheme = document.body ? window.getComputedStyle(document.body).colorScheme || "" : "";
        const alreadyDark =
            rootColorScheme.includes("dark") || bodyColorScheme.includes("dark") || backgroundIsDark();

        let didChange = false;
        if (targetTheme === "dark") {
            if (!alreadyDark) {
                if (!root.classList.contains("dark")) {
                    root.classList.add("dark");
                    didChange = true;
                }
                if (canEditThemeAttribute && currentThemeAttribute !== "dark") {
                    root.dataset.theme = "dark";
                    didChange = true;
                }
            }
        } else {
            if (root.classList.contains("dark")) {
                root.classList.remove("dark");
                didChange = true;
            }
            if (currentThemeAttribute === "dark") {
                root.dataset.theme = "light";
                didChange = true;
            }
        }
        return didChange;
    }, theme);
    if (changed) {
        await waitForImagesDecoded(page);
        await waitForCssTransitions(page);
    } else {
        await settleFrames(page);
    }
}

async function waitForPageSettled(page, options) {
    if (options.readyExpression) {
        await page.waitForFunction(options.readyExpression, undefined, { timeout: 15000 }).catch(() => {});
    }
    await page.evaluate(() => document.fonts?.ready).catch(() => {});
    await waitForImagesDecoded(page);
    await waitForCssTransitions(page);
    if (options.waitMilliseconds > 0) {
        await page.waitForTimeout(options.waitMilliseconds);
    }
}

function clampClip(rect, viewport, padding, maxWidth, maxHeight) {
    if (!rect || rect.width < 8 || rect.height < 8) {
        return null;
    }
    const left = Math.max(0, Math.floor(rect.left - padding));
    const top = Math.max(0, Math.floor(rect.top - padding));
    const right = Math.min(viewport.width, Math.ceil(rect.left + rect.width + padding));
    const bottom = Math.min(viewport.height, Math.ceil(rect.top + rect.height + padding));
    const width = Math.min(maxWidth, Math.max(1, right - left));
    const height = Math.min(maxHeight, Math.max(1, bottom - top));
    if (width < 24 || height < 24) {
        return null;
    }
    return { x: left, y: top, width, height };
}

async function findRegionBoxes(page) {
    return page.evaluate(() => {
        function isVisible(element) {
            if (!element) {
                return false;
            }
            const rect = element.getBoundingClientRect();
            if (rect.width < 4 || rect.height < 4) {
                return false;
            }
            const style = window.getComputedStyle(element);
            return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity || "1") > 0.05;
        }

        function toBox(rect) {
            return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        }

        let heroBox = null;
        const heading = Array.from(document.querySelectorAll("h1")).find(isVisible);
        if (heading) {
            const parent = heading.closest("section, header, main > div, article") || heading.parentElement;
            const headingRect = heading.getBoundingClientRect();
            const parentRect = parent ? parent.getBoundingClientRect() : headingRect;
            const useParent = parentRect.height <= 460 && parentRect.width <= 960;
            heroBox = toBox(useParent ? parentRect : headingRect);
        }

        let controlsBox = null;
        const header = Array.from(document.querySelectorAll("header, nav, [role='toolbar']")).find(isVisible);
        if (header) {
            controlsBox = toBox(header.getBoundingClientRect());
        } else {
            const firstAction = Array.from(document.querySelectorAll("button, a[href]")).find((element) => {
                if (!isVisible(element)) {
                    return false;
                }
                const rect = element.getBoundingClientRect();
                return rect.width >= 40 && rect.height >= 24 && rect.top < window.innerHeight;
            });
            if (firstAction) {
                const group = firstAction.closest("div, section, form") || firstAction;
                const groupRect = group.getBoundingClientRect();
                controlsBox = toBox(groupRect.height <= 260 ? groupRect : firstAction.getBoundingClientRect());
            }
        }

        let stateCandidateIndex = -1;
        let stateCandidateBox = null;
        const candidates = Array.from(document.querySelectorAll("button:not([disabled]), a[href]"));
        for (let index = 0; index < candidates.length; index += 1) {
            const candidate = candidates[index];
            if (!isVisible(candidate)) {
                continue;
            }
            const rect = candidate.getBoundingClientRect();
            const text = (candidate.textContent || "").trim();
            if (
                rect.width >= 24 &&
                rect.height >= 20 &&
                rect.top >= 0 &&
                rect.bottom <= window.innerHeight &&
                rect.left >= 0 &&
                rect.right <= window.innerWidth &&
                text.length > 0
            ) {
                stateCandidateIndex = index;
                stateCandidateBox = toBox(rect);
                break;
            }
        }

        return { heroBox, controlsBox, stateCandidateIndex, stateCandidateBox };
    });
}

function createCompositor(browser) {
    let context = null;
    let page = null;
    async function ensurePage() {
        if (!page) {
            context = await browser.newContext({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 });
            page = await context.newPage();
            await page.setContent("<!doctype html><html><body style='margin:0;padding:0;background:#111114'></body></html>");
        }
        return page;
    }
    return {
        async evaluate(scriptFunction, payload) {
            const activePage = await ensurePage();
            return activePage.evaluate(scriptFunction, payload);
        },
        async renderToPng(scriptFunction, payload, outputPath) {
            const activePage = await ensurePage();
            const dataUrl = await activePage.evaluate(scriptFunction, payload);
            if (!dataUrl) {
                return null;
            }
            const base64 = dataUrl.replace(/^data:image\/png;base64,/, "");
            fs.writeFileSync(outputPath, Buffer.from(base64, "base64"));
            return outputPath;
        },
        async close() {
            if (context) {
                await context.close();
                context = null;
                page = null;
            }
        },
    };
}

async function collectPixelContrastTargets(page) {
    return page.evaluate(() => {
        function parseRgb(value) {
            const match = String(value || "").match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
            if (!match) {
                return null;
            }
            return {
                r: Math.round(Number(match[1])),
                g: Math.round(Number(match[2])),
                b: Math.round(Number(match[3])),
            };
        }
        function isVisible(element) {
            if (!element) {
                return false;
            }
            const rect = element.getBoundingClientRect();
            if (rect.width < 8 || rect.height < 8) {
                return false;
            }
            if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) {
                return false;
            }
            const style = window.getComputedStyle(element);
            return style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity || "1") > 0.05;
        }
        function makeTarget(element, role) {
            const style = window.getComputedStyle(element);
            const fgRgb = parseRgb(style.color);
            if (!fgRgb) {
                return null;
            }
            const rect = element.getBoundingClientRect();
            const fontSize = parseFloat(style.fontSize) || 16;
            const fontWeight = parseInt(style.fontWeight, 10) || 400;
            const isBold = fontWeight >= 700;
            const isLarge = fontSize >= 24 || (isBold && fontSize >= 18.66);
            return {
                role,
                text: (element.innerText || element.textContent || "").trim().slice(0, 64),
                fontSize: Math.round(fontSize * 10) / 10,
                isBold,
                threshold: isLarge ? 3.0 : 4.5,
                fgRgb,
                rect: {
                    left: Math.max(0, rect.left),
                    top: Math.max(0, rect.top),
                    right: Math.min(window.innerWidth, rect.right),
                    bottom: Math.min(window.innerHeight, rect.bottom),
                },
            };
        }
        const targets = [];
        const heading = Array.from(document.querySelectorAll("h1")).find(isVisible);
        if (heading) {
            const target = makeTarget(heading, "h1");
            if (target) {
                targets.push(target);
            }
        }
        const cta = Array.from(document.querySelectorAll("main button, main a.button, main a.cta, button.primary, a.primary, main a[href]"))
            .filter(isVisible)
            .find((element) => {
                const rect = element.getBoundingClientRect();
                const style = window.getComputedStyle(element);
                const text = (element.innerText || element.textContent || "").trim();
                const hasSurface = style.backgroundColor && !style.backgroundColor.endsWith(", 0)") && style.backgroundColor !== "transparent";
                return text.length >= 2 && rect.height >= 28 && rect.width >= 48 && (hasSurface || element.matches("button, .button, .cta, .primary"));
            });
        if (cta) {
            const target = makeTarget(cta, "cta");
            if (target) {
                targets.push(target);
            }
        }
        return targets;
    });
}

async function measurePixelContrast(compositor, imagePath, targets, dpr) {
    if (!imagePath || !Array.isArray(targets) || targets.length === 0) {
        return [];
    }
    const payload = {
        dataUrl: imageFileToDataUrl(imagePath),
        targets,
        scale: dpr,
    };
    return compositor.evaluate(async ({ dataUrl, targets: items, scale }) => {
        const image = await new Promise((resolve, reject) => {
            const element = new Image();
            element.onload = () => resolve(element);
            element.onerror = () => reject(new Error("Failed to decode proof image for pixel contrast"));
            element.src = dataUrl;
        });
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(image, 0, 0);

        function channelLinear(value) {
            const normalized = value / 255;
            return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
        }
        function luminance(r, g, b) {
            return 0.2126 * channelLinear(r) + 0.7152 * channelLinear(g) + 0.0722 * channelLinear(b);
        }
        function contrastRatio(lumA, lumB) {
            const bright = Math.max(lumA, lumB);
            const dark = Math.min(lumA, lumB);
            return (bright + 0.05) / (dark + 0.05);
        }
        function toHex(r, g, b) {
            return (
                "#" +
                [r, g, b]
                    .map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, "0"))
                    .join("")
            );
        }

        const results = [];
        for (const item of items) {
            const left = Math.max(0, Math.floor(item.rect.left * scale));
            const top = Math.max(0, Math.floor(item.rect.top * scale));
            const right = Math.min(canvas.width - 1, Math.ceil(item.rect.right * scale));
            const bottom = Math.min(canvas.height - 1, Math.ceil(item.rect.bottom * scale));
            const width = right - left + 1;
            const height = bottom - top + 1;
            if (width < 4 || height < 4) {
                continue;
            }
            const inset = item.role === "cta" ? Math.max(2, Math.round(4 * scale)) : 0;
            const x0 = Math.min(right, left + inset);
            const y0 = Math.min(bottom, top + inset);
            const x1 = Math.max(x0, right - inset);
            const y1 = Math.max(y0, bottom - inset);
            const ringWidth = x1 - x0 + 1;
            const ringHeight = y1 - y0 + 1;
            const imgData = ctx.getImageData(x0, y0, ringWidth, ringHeight).data;

            const samples = [];
            const pushPixel = (px, py) => {
                const offset = (py * ringWidth + px) * 4;
                samples.push([imgData[offset], imgData[offset + 1], imgData[offset + 2]]);
            };
            const stepX = Math.max(1, Math.floor(ringWidth / 24));
            const stepY = Math.max(1, Math.floor(ringHeight / 16));
            for (let px = 0; px < ringWidth; px += stepX) {
                pushPixel(px, 0);
                if (ringHeight > 1) {
                    pushPixel(px, ringHeight - 1);
                }
            }
            for (let py = stepY; py < ringHeight - 1; py += stepY) {
                pushPixel(0, py);
                if (ringWidth > 1) {
                    pushPixel(ringWidth - 1, py);
                }
            }
            if (samples.length === 0) {
                continue;
            }

            // Pick the dominant quantized bucket so anti-aliased text strokes cannot skew the background.
            const buckets = new Map();
            for (const [r, g, b] of samples) {
                const key = `${Math.round(r / 8) * 8},${Math.round(g / 8) * 8},${Math.round(b / 8) * 8}`;
                const entry = buckets.get(key) || { count: 0, sumR: 0, sumG: 0, sumB: 0 };
                entry.count += 1;
                entry.sumR += r;
                entry.sumG += g;
                entry.sumB += b;
                buckets.set(key, entry);
            }
            let bestBucket = null;
            for (const entry of buckets.values()) {
                if (!bestBucket || entry.count > bestBucket.count) {
                    bestBucket = entry;
                }
            }
            const bgR = bestBucket.sumR / bestBucket.count;
            const bgG = bestBucket.sumG / bestBucket.count;
            const bgB = bestBucket.sumB / bestBucket.count;
            const fgLum = luminance(item.fgRgb.r, item.fgRgb.g, item.fgRgb.b);
            const bgLum = luminance(bgR, bgG, bgB);
            const contrast = Math.round(contrastRatio(fgLum, bgLum) * 100) / 100;
            results.push({
                role: item.role,
                text: item.text,
                contrast,
                threshold: item.threshold,
                passed: contrast >= item.threshold,
                bgHex: toHex(bgR, bgG, bgB),
                fgHex: toHex(item.fgRgb.r, item.fgRgb.g, item.fgRgb.b),
            });
        }
        return results;
    }, payload);
}

async function stitchStateStrip(compositor, stateFiles, outputPath) {
    const entries = stateFiles.map((item) => ({
        label: item.label,
        dataUrl: imageFileToDataUrl(item.filePath),
    }));
    return compositor.renderToPng(
        async (items) => {
            const loaded = await Promise.all(
                items.map(
                    (item) =>
                        new Promise((resolve, reject) => {
                            const image = new Image();
                            image.onload = () => resolve({ label: item.label, image });
                            image.onerror = () => reject(new Error(`Failed to decode state image ${item.label}`));
                            image.src = item.dataUrl;
                        })
                )
            );
            const padding = 20;
            const gap = 18;
            const labelHeight = 28;
            const maxHeight = Math.max(...loaded.map((item) => item.image.naturalHeight));
            const totalWidth =
                padding * 2 +
                loaded.reduce((sum, item) => sum + item.image.naturalWidth, 0) +
                gap * Math.max(0, loaded.length - 1);
            const totalHeight = padding * 2 + labelHeight + maxHeight;

            const canvas = document.createElement("canvas");
            canvas.width = totalWidth;
            canvas.height = totalHeight;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#18181b";
            ctx.fillRect(0, 0, totalWidth, totalHeight);

            ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
            ctx.textBaseline = "middle";

            let cursorX = padding;
            for (const item of loaded) {
                ctx.fillStyle = "#e4e4e7";
                ctx.fillText(item.label, cursorX, padding + 10);
                const imageY = padding + labelHeight + Math.round((maxHeight - item.image.naturalHeight) / 2);
                ctx.drawImage(item.image, cursorX, imageY);
                ctx.strokeStyle = "rgba(255,255,255,0.16)";
                ctx.lineWidth = 1;
                ctx.strokeRect(cursorX + 0.5, imageY + 0.5, item.image.naturalWidth - 1, item.image.naturalHeight - 1);
                cursorX += item.image.naturalWidth + gap;
            }
            return canvas.toDataURL("image/png");
        },
        entries,
        outputPath
    );
}

async function renderEdgeRulerImage(compositor, sourceImagePath, outputPath) {
    const dataUrl = imageFileToDataUrl(sourceImagePath);
    return compositor.renderToPng(
        async (imageSource) => {
            const image = await new Promise((resolve, reject) => {
                const element = new Image();
                element.onload = () => resolve(element);
                element.onerror = () => reject(new Error("Failed to load desktop image for edge ruler"));
                element.src = imageSource;
            });
            const maxContentWidth = 1600;
            const scale = Math.min(1, maxContentWidth / image.naturalWidth);
            const contentWidth = Math.round(image.naturalWidth * scale);
            const contentHeight = Math.round(image.naturalHeight * scale);
            const rulerSize = 28;

            const canvas = document.createElement("canvas");
            canvas.width = contentWidth + rulerSize;
            canvas.height = contentHeight + rulerSize;
            const ctx = canvas.getContext("2d");

            ctx.fillStyle = "#111114";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, rulerSize, rulerSize, contentWidth, contentHeight);

            ctx.strokeStyle = "rgba(255,255,255,0.35)";
            ctx.fillStyle = "#d4d4d8";
            ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
            ctx.lineWidth = 1;

            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            for (let percent = 0; percent <= 100; percent += 10) {
                const tickX = rulerSize + Math.round((contentWidth * percent) / 100);
                ctx.beginPath();
                ctx.moveTo(tickX + 0.5, rulerSize - 6);
                ctx.lineTo(tickX + 0.5, rulerSize);
                ctx.stroke();
                const labelX = Math.min(canvas.width - 14, Math.max(rulerSize + 10, tickX));
                ctx.fillText(`${percent}%`, labelX, 11);
            }

            ctx.textAlign = "right";
            ctx.textBaseline = "middle";
            for (let percent = 0; percent <= 100; percent += 10) {
                const tickY = rulerSize + Math.round((contentHeight * percent) / 100);
                ctx.beginPath();
                ctx.moveTo(rulerSize - 6, tickY + 0.5);
                ctx.lineTo(rulerSize, tickY + 0.5);
                ctx.stroke();
                if (percent > 0 && percent < 100) {
                    ctx.fillText(`${percent}`, rulerSize - 8, tickY);
                }
            }
            return canvas.toDataURL("image/png");
        },
        dataUrl,
        outputPath
    );
}

async function renderProofSheet(compositor, tiles, titleText, outputPath) {
    const payload = {
        title: titleText,
        tiles: tiles.map((tile) => ({
            label: tile.label,
            colSpan: tile.colSpan || 1,
            dataUrl: imageFileToDataUrl(tile.filePath),
        })),
    };
    return compositor.renderToPng(
        async ({ title, tiles: items }) => {
            const loaded = await Promise.all(
                items.map(
                    (item) =>
                        new Promise((resolve, reject) => {
                            const image = new Image();
                            image.onload = () => resolve({ label: item.label, colSpan: item.colSpan, image });
                            image.onerror = () => reject(new Error(`Failed to decode proof tile ${item.label}`));
                            image.src = item.dataUrl;
                        })
                )
            );
            const canvasWidth = 1800;
            const padding = 28;
            const gap = 20;
            const headerHeight = 46;
            const labelHeight = 26;
            const halfWidth = Math.floor((canvasWidth - padding * 2 - gap) / 2);

            const rows = [];
            let currentRow = [];
            let usedSpan = 0;
            for (const item of loaded) {
                const span = Math.min(2, item.colSpan);
                if (usedSpan + span > 2 && currentRow.length > 0) {
                    rows.push(currentRow);
                    currentRow = [];
                    usedSpan = 0;
                }
                currentRow.push({ ...item, span });
                usedSpan += span;
            }
            if (currentRow.length > 0) {
                rows.push(currentRow);
            }

            const rowLayouts = rows.map((row) => {
                const placed = row.map((item) => {
                    const boxWidth = item.span === 2 ? canvasWidth - padding * 2 : halfWidth;
                    const maxTileHeight = item.span === 2 ? 600 : 560;
                    const scale = Math.min(boxWidth / item.image.naturalWidth, maxTileHeight / item.image.naturalHeight, 1);
                    const drawWidth = Math.round(item.image.naturalWidth * scale);
                    const drawHeight = Math.round(item.image.naturalHeight * scale);
                    return { ...item, boxWidth, drawWidth, drawHeight };
                });
                const rowHeight = Math.max(...placed.map((item) => item.drawHeight)) + labelHeight;
                return { placed, rowHeight };
            });

            const totalHeight =
                padding * 2 +
                headerHeight +
                rowLayouts.reduce((sum, row) => sum + row.rowHeight, 0) +
                gap * Math.max(0, rowLayouts.length - 1);

            const canvas = document.createElement("canvas");
            canvas.width = canvasWidth;
            canvas.height = totalHeight;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#0e0e11";
            ctx.fillRect(0, 0, canvasWidth, totalHeight);

            ctx.fillStyle = "#f4f4f5";
            ctx.font = "600 18px ui-sans-serif, system-ui, -apple-system, sans-serif";
            ctx.textBaseline = "middle";
            ctx.fillText(title, padding, padding + 14);

            let cursorY = padding + headerHeight;
            for (const row of rowLayouts) {
                let cursorX = padding;
                for (const item of row.placed) {
                    ctx.fillStyle = "#a1a1aa";
                    ctx.font = "600 12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
                    ctx.fillText(item.label, cursorX, cursorY + 10);

                    const imageX = cursorX + Math.round((item.boxWidth - item.drawWidth) / 2);
                    const imageY = cursorY + labelHeight;
                    ctx.fillStyle = "#18181b";
                    ctx.fillRect(imageX, imageY, item.drawWidth, item.drawHeight);
                    ctx.drawImage(item.image, imageX, imageY, item.drawWidth, item.drawHeight);
                    ctx.strokeStyle = "rgba(255,255,255,0.12)";
                    ctx.lineWidth = 1;
                    ctx.strokeRect(imageX + 0.5, imageY + 0.5, item.drawWidth - 1, item.drawHeight - 1);
                    cursorX += item.boxWidth + gap;
                }
                cursorY += row.rowHeight + gap;
            }
            return canvas.toDataURL("image/png");
        },
        payload,
        outputPath
    );
}

async function renderDiffPair(compositor, beforeImagePath, afterImagePath, outputPath) {
    const payload = {
        beforeUrl: imageFileToDataUrl(beforeImagePath),
        afterUrl: imageFileToDataUrl(afterImagePath),
    };
    const result = await compositor.evaluate(async ({ beforeUrl, afterUrl }) => {
        function loadImage(source) {
            return new Promise((resolve, reject) => {
                const image = new Image();
                image.onload = () => resolve(image);
                image.onerror = () => reject(new Error("Failed to decode diff image"));
                image.src = source;
            });
        }
        const [beforeImage, afterImage] = await Promise.all([loadImage(beforeUrl), loadImage(afterUrl)]);
        const padding = 24;
        const gap = 16;
        const labelHeight = 30;
        const tileMaxWidth = 640;

        const targetWidth = Math.min(
            tileMaxWidth,
            Math.max(beforeImage.naturalWidth, afterImage.naturalWidth)
        );
        const beforeHeight = Math.round((beforeImage.naturalHeight * targetWidth) / beforeImage.naturalWidth);
        const afterHeight = Math.round((afterImage.naturalHeight * targetWidth) / afterImage.naturalWidth);
        const compareHeight = Math.max(beforeHeight, afterHeight);

        const beforeCanvas = document.createElement("canvas");
        beforeCanvas.width = targetWidth;
        beforeCanvas.height = compareHeight;
        const beforeCtx = beforeCanvas.getContext("2d", { willReadFrequently: true });
        beforeCtx.fillStyle = "#18181b";
        beforeCtx.fillRect(0, 0, targetWidth, compareHeight);
        beforeCtx.drawImage(beforeImage, 0, 0, targetWidth, beforeHeight);

        const afterCanvas = document.createElement("canvas");
        afterCanvas.width = targetWidth;
        afterCanvas.height = compareHeight;
        const afterCtx = afterCanvas.getContext("2d", { willReadFrequently: true });
        afterCtx.fillStyle = "#18181b";
        afterCtx.fillRect(0, 0, targetWidth, compareHeight);
        afterCtx.drawImage(afterImage, 0, 0, targetWidth, afterHeight);

        const beforeData = beforeCtx.getImageData(0, 0, targetWidth, compareHeight).data;
        const afterData = afterCtx.getImageData(0, 0, targetWidth, compareHeight).data;

        const heatCanvas = document.createElement("canvas");
        heatCanvas.width = targetWidth;
        heatCanvas.height = compareHeight;
        const heatCtx = heatCanvas.getContext("2d");
        const heatImage = heatCtx.createImageData(targetWidth, compareHeight);
        const heatData = heatImage.data;

        let changedPixels = 0;
        let maxDelta = 0;
        const totalPixels = targetWidth * compareHeight;
        for (let offset = 0; offset < totalPixels * 4; offset += 4) {
            const diffR = Math.abs(beforeData[offset] - afterData[offset]);
            const diffG = Math.abs(beforeData[offset + 1] - afterData[offset + 1]);
            const diffB = Math.abs(beforeData[offset + 2] - afterData[offset + 2]);
            const delta = Math.max(diffR, diffG, diffB);
            if (delta > maxDelta) {
                maxDelta = delta;
            }
            if (delta > 16) {
                changedPixels += 1;
                heatData[offset] = 239;
                heatData[offset + 1] = 68;
                heatData[offset + 2] = 68;
                heatData[offset + 3] = 230;
            } else {
                const gray = Math.round(
                    (afterData[offset] * 0.2126 + afterData[offset + 1] * 0.7152 + afterData[offset + 2] * 0.0722) * 0.42
                );
                heatData[offset] = gray;
                heatData[offset + 1] = gray;
                heatData[offset + 2] = gray;
                heatData[offset + 3] = 255;
            }
        }
        heatCtx.putImageData(heatImage, 0, 0);

        const changedPercent = totalPixels > 0 ? Number(((changedPixels / totalPixels) * 100).toFixed(2)) : 0;

        const canvas = document.createElement("canvas");
        canvas.width = padding * 2 + targetWidth * 3 + gap * 2;
        canvas.height = padding * 2 + labelHeight + compareHeight;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#0e0e11";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.font = "600 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
        ctx.textBaseline = "middle";

        ctx.fillStyle = "#a1a1aa";
        ctx.fillText("BEFORE", padding, padding + 12);
        ctx.drawImage(beforeCanvas, padding, padding + labelHeight);

        const afterX = padding + targetWidth + gap;
        ctx.fillStyle = "#f4f4f5";
        ctx.fillText("AFTER", afterX, padding + 12);
        ctx.drawImage(afterCanvas, afterX, padding + labelHeight);

        const heatX = afterX + targetWidth + gap;
        ctx.fillStyle = changedPixels > 0 ? "#f87171" : "#86efac";
        ctx.fillText(`DIFF (${changedPercent}% changed)`, heatX, padding + 12);
        ctx.drawImage(heatCanvas, heatX, padding + labelHeight);

        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 1;
        ctx.strokeRect(padding + 0.5, padding + labelHeight + 0.5, targetWidth - 1, compareHeight - 1);
        ctx.strokeRect(afterX + 0.5, padding + labelHeight + 0.5, targetWidth - 1, compareHeight - 1);
        ctx.strokeRect(heatX + 0.5, padding + labelHeight + 0.5, targetWidth - 1, compareHeight - 1);

        return {
            dataUrl: canvas.toDataURL("image/png"),
            changedPixels,
            totalPixels,
            changedPercent,
            maxDelta,
            identical: changedPixels === 0,
        };
    }, payload);

    if (!result || !result.dataUrl) {
        return null;
    }
    const base64 = result.dataUrl.replace(/^data:image\/png;base64,/, "");
    fs.writeFileSync(outputPath, Buffer.from(base64, "base64"));
    return {
        path: outputPath,
        changedPixels: result.changedPixels,
        totalPixels: result.totalPixels,
        changedPercent: result.changedPercent,
        maxDelta: result.maxDelta,
        identical: result.identical,
    };
}

function escapeHtml(text) {
    return String(text || "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}

function buildReviewHtml(targetUrl, relativeFiles, dpr, pixelDiff) {
    const entries = [];
    if (relativeFiles.desktopLight) {
        entries.push({ key: "1", id: "desktop-light", label: "Desktop Light", file: relativeFiles.desktopLight });
    }
    if (relativeFiles.desktopDark) {
        entries.push({ key: "D", id: "desktop-dark", label: "Desktop Dark", file: relativeFiles.desktopDark });
    }
    if (relativeFiles.tabletLight) {
        entries.push({ key: "2", id: "tablet-light", label: "Tablet", file: relativeFiles.tabletLight });
    }
    if (relativeFiles.mobileLight) {
        entries.push({ key: "3", id: "mobile-light", label: "Mobile Light", file: relativeFiles.mobileLight });
    }
    if (relativeFiles.mobileDark) {
        entries.push({ key: "M", id: "mobile-dark", label: "Mobile Dark", file: relativeFiles.mobileDark });
    }
    if (relativeFiles.mobileFull) {
        entries.push({ key: "F", id: "mobile-full", label: "Mobile Full", file: relativeFiles.mobileFull });
    }
    if (relativeFiles.cropHero) {
        entries.push({ key: "4", id: "crop-hero", label: "Hero 1:1", file: relativeFiles.cropHero });
    }
    if (relativeFiles.cropControls) {
        entries.push({ key: "5", id: "crop-controls", label: "Controls 1:1", file: relativeFiles.cropControls });
    }
    if (relativeFiles.statesStrip) {
        entries.push({ key: "6", id: "states-strip", label: "States", file: relativeFiles.statesStrip });
    }
    if (relativeFiles.before) {
        entries.push({ key: "B", id: "before", label: "Before", file: relativeFiles.before });
    }
    if (relativeFiles.diffPair) {
        entries.push({ key: "7", id: "diff-pair", label: "Diff Pair", file: relativeFiles.diffPair });
    }

    const serialized = JSON.stringify(entries).replaceAll("</script", "<\\/script");
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>loupe Proof Review</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #111114; color: #f4f4f5; font-family: 'Pawl Sans', ui-sans-serif, system-ui, -apple-system, sans-serif; }
  .stage { min-height: 100vh; display: flex; flex-direction: column; align-items: center; padding: 20px 20px 92px; }
  .meta { width: 100%; max-width: 1440px; display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; font-size: 13px; color: #a1a1aa; }
  .meta strong { color: #f4f4f5; font-weight: 500; }
  .frame { width: 100%; max-width: 1440px; display: flex; justify-content: center; overflow: auto; }
  .frame img { display: block; max-width: 100%; height: auto; border-radius: 6px; box-shadow: 0 0 0 1px rgba(255,255,255,0.12); background: #ffffff; }
  .frame.zoom-native img { max-width: none; }
  .picker { position: fixed; bottom: 20px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 999px; background: rgba(17,17,20,0.92); box-shadow: 0 0 0 1px rgba(255,255,255,0.12) inset, 0 10px 28px rgba(0,0,0,0.45); backdrop-filter: blur(12px); }
  .picker button { border: 0; background: transparent; color: rgba(255,255,255,0.62); font: 500 13px/1 'Pawl Sans', ui-sans-serif, system-ui, sans-serif; height: 30px; padding: 0 12px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
  .picker button:hover { color: #ffffff; }
  .picker button[data-active="true"] { background: rgba(255,255,255,0.16); color: #ffffff; }
  .picker .sep { width: 1px; height: 16px; margin: 0 4px; background: rgba(255,255,255,0.16); }
</style>
</head>
<body>
<div class="stage">
  <div class="meta">
    <div><strong id="view-label">Proof</strong> <span>${escapeHtml(targetUrl)} (${dpr}x DPR${pixelDiff ? ` | diff ${pixelDiff.changedPercent}%` : ""})</span></div>
    <div>Keys: L/D Light/Dark, M Mobile Dark, F Mobile Full, B/A Before/After, 1-7 Views, Z Fit/1:1</div>
  </div>
  <div id="frame" class="frame"><img id="preview" alt="Proof view" /></div>
</div>
<nav class="picker" id="picker" aria-label="Proof views"></nav>
<script>
const VIEWS = ${serialized};
let activeIndex = 0;
let zoomNative = false;
const preview = document.getElementById("preview");
const viewLabel = document.getElementById("view-label");
const frame = document.getElementById("frame");
const picker = document.getElementById("picker");

function selectView(index) {
  if (!VIEWS.length) return;
  activeIndex = (index + VIEWS.length) % VIEWS.length;
  const item = VIEWS[activeIndex];
  preview.src = item.file;
  preview.alt = item.label;
  viewLabel.textContent = item.label;
  picker.querySelectorAll("button[data-index]").forEach((button) => {
    button.dataset.active = String(Number(button.dataset.index) === activeIndex);
  });
}

function selectById(id) {
  const index = VIEWS.findIndex((item) => item.id === id);
  if (index >= 0) selectView(index);
}

VIEWS.forEach((item, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.index = String(index);
  button.textContent = item.label;
  button.addEventListener("click", () => selectView(index));
  picker.append(button);
});

const separator = document.createElement("span");
separator.className = "sep";
picker.append(separator);

const zoomButton = document.createElement("button");
zoomButton.type = "button";
zoomButton.textContent = "1:1";
zoomButton.addEventListener("click", () => {
  zoomNative = !zoomNative;
  frame.classList.toggle("zoom-native", zoomNative);
  zoomButton.dataset.active = String(zoomNative);
});
picker.append(zoomButton);

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === "l" || key === "a") selectById("desktop-light");
  else if (key === "d") selectById("desktop-dark");
  else if (key === "m") selectById("mobile-dark");
  else if (key === "f") selectById("mobile-full");
  else if (key === "b") selectById("before");
  else if (key === "z") zoomButton.click();
  else if (key === "arrowright") selectView(activeIndex + 1);
  else if (key === "arrowleft") selectView(activeIndex - 1);
  else {
    const match = VIEWS.findIndex((item) => item.key.toLowerCase() === key);
    if (match >= 0) selectView(match);
  }
});

selectView(0);
</script>
</body>
</html>
`;
}

function resolveBeforeImagePath(beforePath) {
    if (!beforePath) {
        return null;
    }
    const resolved = path.resolve(beforePath);
    if (!fs.existsSync(resolved)) {
        return null;
    }
    const stats = fs.statSync(resolved);
    if (stats.isDirectory()) {
        const candidate = path.join(resolved, "desktop-light.png");
        return fs.existsSync(candidate) ? candidate : null;
    }
    return resolved;
}

export async function captureProofPack(browser, targetUrl, options = {}) {
    const proofDirectory = path.resolve(options.proofDirectory);
    fs.mkdirSync(proofDirectory, { recursive: true });

    const dpr = clampDeviceScaleFactor(options.dpr);
    const themes = Array.isArray(options.themes) && options.themes.length > 0 ? options.themes : ["light", "dark"];
    const { desktop, tablet, mobile } = resolveProofViewports(options.viewports);

    const absoluteFiles = {};
    const relativeFiles = {};
    const registerFile = (key, filename) => {
        absoluteFiles[key] = path.join(proofDirectory, filename);
        relativeFiles[key] = filename;
        return absoluteFiles[key];
    };

    const primaryTheme = themes.includes("light") ? "light" : themes[0];
    const hasDarkTheme = themes.includes("dark");
    const needSeparateDark = hasDarkTheme && primaryTheme !== "dark";

    const tempStatePaths = [];
    let stateStripEntries = null;
    let desktopPrimaryTargets = [];
    let desktopDarkTargets = [];

    const captureDesktopPrimary = async () => {
        const desktopContext = await browser.newContext({
            ...(options.storageStatePath ? { storageState: options.storageStatePath } : {}),
            ...(options.extraHTTPHeaders ? { extraHTTPHeaders: options.extraHTTPHeaders } : {}),
            viewport: { width: desktop.width, height: desktop.height },
            deviceScaleFactor: dpr,
            colorScheme: primaryTheme,
        });
        try {
            const page = await desktopContext.newPage();
            await navigateSettled(page, targetUrl);
            await waitForPageSettled(page, options);

            await applyTheme(page, primaryTheme);
            const primaryDesktopKey = primaryTheme === "dark" ? "desktopDark" : "desktopLight";
            const primaryDesktopFile = primaryTheme === "dark" ? "desktop-dark.png" : "desktop-light.png";
            await page.screenshot({ path: registerFile(primaryDesktopKey, primaryDesktopFile) });
            desktopPrimaryTargets = await collectPixelContrastTargets(page);

            const boxes = await findRegionBoxes(page);
            const heroClip = clampClip(boxes.heroBox, desktop, 32, 900, 520);
            if (heroClip) {
                await page.screenshot({ path: registerFile("cropHero", "crop-hero.png"), clip: heroClip });
            }
            const controlsClip = clampClip(boxes.controlsBox, desktop, 24, 900, 360);
            if (controlsClip) {
                await page.screenshot({ path: registerFile("cropControls", "crop-controls.png"), clip: controlsClip });
            }

            if (boxes.stateCandidateIndex >= 0 && boxes.stateCandidateBox) {
                const stateClip = clampClip(boxes.stateCandidateBox, desktop, 16, 480, 180);
                if (stateClip) {
                    const restPath = path.join(proofDirectory, "__state-rest.png");
                    const hoverPath = path.join(proofDirectory, "__state-hover.png");
                    const focusPath = path.join(proofDirectory, "__state-focus.png");
                    tempStatePaths.push(restPath, hoverPath, focusPath);

                    await page.screenshot({ path: restPath, clip: stateClip });

                    const candidateLocator = page.locator("button:not([disabled]), a[href]").nth(boxes.stateCandidateIndex);
                    await candidateLocator.hover({ force: true }).catch(() => {});
                    await settleFrames(page);
                    await page.screenshot({ path: hoverPath, clip: stateClip });

                    await page.mouse.move(0, 0).catch(() => {});
                    await candidateLocator
                        .evaluate((element) => {
                            element.focus({ focusVisible: true });
                        })
                        .catch(() => {});
                    await settleFrames(page);
                    await page.screenshot({ path: focusPath, clip: stateClip });

                    stateStripEntries = [
                        { label: "REST", filePath: restPath },
                        { label: "HOVER", filePath: hoverPath },
                        { label: "FOCUS", filePath: focusPath },
                    ];
                }
            }
        } finally {
            await desktopContext.close();
        }
    };

    const captureDesktopDark = async () => {
        const desktopDarkContext = await browser.newContext({
            ...(options.storageStatePath ? { storageState: options.storageStatePath } : {}),
            ...(options.extraHTTPHeaders ? { extraHTTPHeaders: options.extraHTTPHeaders } : {}),
            viewport: { width: desktop.width, height: desktop.height },
            deviceScaleFactor: dpr,
            colorScheme: "dark",
        });
        try {
            const desktopDarkPage = await desktopDarkContext.newPage();
            await navigateSettled(desktopDarkPage, targetUrl);
            await waitForPageSettled(desktopDarkPage, options);
            await applyTheme(desktopDarkPage, "dark");
            await desktopDarkPage.screenshot({ path: registerFile("desktopDark", "desktop-dark.png") });
            desktopDarkTargets = await collectPixelContrastTargets(desktopDarkPage);
        } finally {
            await desktopDarkContext.close();
        }
    };

    const captureTabletLight = async () => {
        const tabletContext = await browser.newContext({
            ...(options.storageStatePath ? { storageState: options.storageStatePath } : {}),
            ...(options.extraHTTPHeaders ? { extraHTTPHeaders: options.extraHTTPHeaders } : {}),
            viewport: { width: tablet.width, height: tablet.height },
            deviceScaleFactor: dpr,
            colorScheme: primaryTheme,
            hasTouch: true,
            isMobile: false,
        });
        try {
            const tabletPage = await tabletContext.newPage();
            await navigateSettled(tabletPage, targetUrl);
            await waitForPageSettled(tabletPage, options);
            await applyTheme(tabletPage, primaryTheme);
            await tabletPage.screenshot({ path: registerFile("tabletLight", "tablet-light.png") });
        } finally {
            await tabletContext.close();
        }
    };

    const captureMobilePrimary = async () => {
        const mobileContext = await browser.newContext({
            ...(options.storageStatePath ? { storageState: options.storageStatePath } : {}),
            ...(options.extraHTTPHeaders ? { extraHTTPHeaders: options.extraHTTPHeaders } : {}),
            viewport: { width: mobile.width, height: mobile.height },
            deviceScaleFactor: dpr,
            colorScheme: primaryTheme,
            hasTouch: true,
            isMobile: false,
        });
        try {
            const mobilePage = await mobileContext.newPage();
            await navigateSettled(mobilePage, targetUrl);
            await waitForPageSettled(mobilePage, options);
            await applyTheme(mobilePage, primaryTheme);
            await mobilePage.screenshot({ path: registerFile("mobileLight", "mobile-light.png") });

            const scrollHeight = await mobilePage.evaluate(() =>
                Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight || 0)
            );
            const cappedHeight = Math.min(Math.max(scrollHeight, mobile.height), 6000);
            if (cappedHeight > mobile.height + 80) {
                await mobilePage.screenshot({
                    path: registerFile("mobileFull", "mobile-full.png"),
                    fullPage: true,
                    clip: { x: 0, y: 0, width: mobile.width, height: cappedHeight },
                });
            } else {
                await mobilePage.screenshot({
                    path: registerFile("mobileFull", "mobile-full.png"),
                    fullPage: true,
                });
            }
        } finally {
            await mobileContext.close();
        }
    };

    const captureMobileDark = async () => {
        const mobileDarkContext = await browser.newContext({
            ...(options.storageStatePath ? { storageState: options.storageStatePath } : {}),
            ...(options.extraHTTPHeaders ? { extraHTTPHeaders: options.extraHTTPHeaders } : {}),
            viewport: { width: mobile.width, height: mobile.height },
            deviceScaleFactor: dpr,
            colorScheme: "dark",
            hasTouch: true,
            isMobile: false,
        });
        try {
            const mobileDarkPage = await mobileDarkContext.newPage();
            await navigateSettled(mobileDarkPage, targetUrl);
            await waitForPageSettled(mobileDarkPage, options);
            await applyTheme(mobileDarkPage, "dark");
            await mobileDarkPage.screenshot({ path: registerFile("mobileDark", "mobile-dark.png") });
        } finally {
            await mobileDarkContext.close();
        }
    };

    const captureTasks = [captureDesktopPrimary(), captureTabletLight(), captureMobilePrimary()];
    if (needSeparateDark) {
        captureTasks.push(captureDesktopDark(), captureMobileDark());
    }

    const compositor = createCompositor(browser);
    let pixelDiff = null;
    const pixelContrast = {};

    try {
        await Promise.all(captureTasks);

        if (stateStripEntries) {
            await stitchStateStrip(compositor, stateStripEntries, registerFile("statesStrip", "states-strip.png"));
        }

        const gridSourcePath = absoluteFiles.desktopLight || absoluteFiles.desktopDark;
        if (gridSourcePath) {
            await renderEdgeRulerImage(compositor, gridSourcePath, registerFile("desktopLightGrid", "desktop-light-grid.png"));
        }

        const beforeImagePath = resolveBeforeImagePath(options.beforePath);
        if (beforeImagePath && gridSourcePath) {
            const copiedBeforePath = registerFile("before", `before${path.extname(beforeImagePath) || ".png"}`);
            if (path.resolve(beforeImagePath) !== path.resolve(copiedBeforePath)) {
                fs.copyFileSync(beforeImagePath, copiedBeforePath);
            }
            const diffStats = await renderDiffPair(
                compositor,
                beforeImagePath,
                gridSourcePath,
                registerFile("diffPair", "diff-pair.png")
            );
            if (diffStats) {
                pixelDiff = {
                    changedPixels: diffStats.changedPixels,
                    totalPixels: diffStats.totalPixels,
                    changedPercent: diffStats.changedPercent,
                    maxDelta: diffStats.maxDelta,
                    identical: diffStats.identical,
                };
            }
        }

        if (primaryTheme === "dark") {
            pixelContrast.desktopDark = await measurePixelContrast(
                compositor,
                absoluteFiles.desktopDark,
                desktopPrimaryTargets,
                dpr
            );
        } else {
            pixelContrast.desktopLight = await measurePixelContrast(
                compositor,
                absoluteFiles.desktopLight,
                desktopPrimaryTargets,
                dpr
            );
            if (absoluteFiles.desktopDark && desktopDarkTargets.length > 0) {
                pixelContrast.desktopDark = await measurePixelContrast(
                    compositor,
                    absoluteFiles.desktopDark,
                    desktopDarkTargets,
                    dpr
                );
            }
        }

        const sheetTiles = [];
        if (absoluteFiles.desktopLight) {
            sheetTiles.push({ label: `DESKTOP LIGHT (${desktop.width}x${desktop.height} @${dpr}x)`, filePath: absoluteFiles.desktopLight, colSpan: 1 });
        }
        if (absoluteFiles.desktopDark) {
            sheetTiles.push({ label: `DESKTOP DARK (${desktop.width}x${desktop.height} @${dpr}x)`, filePath: absoluteFiles.desktopDark, colSpan: 1 });
        }
        if (absoluteFiles.tabletLight) {
            sheetTiles.push({ label: `TABLET (${tablet.width}x${tablet.height} @${dpr}x touch)`, filePath: absoluteFiles.tabletLight, colSpan: 1 });
        }
        if (absoluteFiles.mobileLight) {
            sheetTiles.push({ label: `MOBILE (${mobile.width}x${mobile.height} @${dpr}x touch)`, filePath: absoluteFiles.mobileLight, colSpan: 1 });
        }
        if (absoluteFiles.mobileDark) {
            sheetTiles.push({ label: `MOBILE DARK (${mobile.width}x${mobile.height} @${dpr}x touch)`, filePath: absoluteFiles.mobileDark, colSpan: 1 });
        }
        if (absoluteFiles.cropHero) {
            sheetTiles.push({ label: "HERO 1:1 CROP", filePath: absoluteFiles.cropHero, colSpan: 1 });
        }
        if (absoluteFiles.cropControls) {
            sheetTiles.push({ label: "CONTROLS 1:1 CROP", filePath: absoluteFiles.cropControls, colSpan: 1 });
        }
        if (absoluteFiles.statesStrip) {
            sheetTiles.push({ label: "STATES (REST / HOVER / FOCUS)", filePath: absoluteFiles.statesStrip, colSpan: 1 });
        }
        if (sheetTiles.length > 0) {
            await renderProofSheet(
                compositor,
                sheetTiles,
                `loupe Proof Pack | ${targetUrl} | ${dpr}x DPR`,
                registerFile("proofSheet", "proof-sheet.png")
            );
        }
    } finally {
        await compositor.close();
        for (const tempPath of tempStatePaths) {
            try {
                if (fs.existsSync(tempPath)) {
                    fs.unlinkSync(tempPath);
                }
            } catch {
                // ignore temp cleanup error
            }
        }
    }

    const reviewPath = registerFile("reviewHtml", "review.html");
    fs.writeFileSync(reviewPath, buildReviewHtml(targetUrl, relativeFiles, dpr, pixelDiff), "utf8");

    const portableManifest = {
        url: targetUrl,
        generatedAt: new Date().toISOString(),
        dpr,
        themes,
        viewports: { desktop, tablet, mobile },
        ...(pixelDiff ? { pixelDiff } : {}),
        ...(Object.keys(pixelContrast).length > 0 ? { pixelContrast } : {}),
        files: relativeFiles,
    };
    const manifestPath = registerFile("manifest", "manifest.json");
    fs.writeFileSync(manifestPath, JSON.stringify(portableManifest, null, 2) + "\n", "utf8");

    return {
        ...portableManifest,
        directory: proofDirectory,
        files: absoluteFiles,
    };
}
