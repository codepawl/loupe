import { inflateSync } from "node:zlib";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const MAX_PIXEL_TARGETS = 6;
const GLYPH_DELTA_THRESHOLD = 5;
const MIN_GLYPH_PIXELS = 8;

function paethPredictor(left, up, upLeft) {
    const initial = left + up - upLeft;
    const distLeft = Math.abs(initial - left);
    const distUp = Math.abs(initial - up);
    const distUpLeft = Math.abs(initial - upLeft);
    if (distLeft <= distUp && distLeft <= distUpLeft) {
        return left;
    }
    if (distUp <= distUpLeft) {
        return up;
    }
    return upLeft;
}

export function decodePngBuffer(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 33) {
        throw new Error("Invalid PNG buffer: too short.");
    }
    if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
        throw new Error("Invalid PNG buffer: bad signature.");
    }

    let offset = 8;
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    let interlace = 0;
    const idatChunks = [];

    while (offset + 8 <= buffer.length) {
        const length = buffer.readUInt32BE(offset);
        const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
        const dataStart = offset + 8;
        const dataEnd = dataStart + length;
        if (dataEnd + 4 > buffer.length) {
            break;
        }
        if (type === "IHDR") {
            width = buffer.readUInt32BE(dataStart);
            height = buffer.readUInt32BE(dataStart + 4);
            bitDepth = buffer[dataStart + 8];
            colorType = buffer[dataStart + 9];
            interlace = buffer[dataStart + 12];
        } else if (type === "IDAT") {
            idatChunks.push(buffer.subarray(dataStart, dataEnd));
        } else if (type === "IEND") {
            break;
        }
        offset = dataEnd + 4;
    }

    if (width <= 0 || height <= 0) {
        throw new Error("Invalid PNG buffer: missing IHDR dimensions.");
    }
    if (bitDepth !== 8) {
        throw new Error(`Unsupported PNG bit depth: ${bitDepth}`);
    }
    if (interlace !== 0) {
        throw new Error(`Unsupported interlaced PNG (method ${interlace}).`);
    }
    const bytesPerPixel = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
    if (!bytesPerPixel) {
        throw new Error(`Unsupported PNG color type: ${colorType}`);
    }

    const compressed = Buffer.concat(idatChunks);
    const inflated = inflateSync(compressed);
    const stride = width * bytesPerPixel;
    const expectedSize = (stride + 1) * height;
    if (inflated.length < expectedSize) {
        throw new Error("Invalid PNG buffer: truncated scanline data.");
    }

    const rgba = new Uint8Array(width * height * 4);
    const previousRow = new Uint8Array(stride);
    const currentRow = new Uint8Array(stride);

    let readOffset = 0;
    for (let row = 0; row < height; row += 1) {
        const filterType = inflated[readOffset];
        readOffset += 1;
        for (let col = 0; col < stride; col += 1) {
            const raw = inflated[readOffset + col];
            const left = col >= bytesPerPixel ? currentRow[col - bytesPerPixel] : 0;
            const up = previousRow[col];
            const upLeft = col >= bytesPerPixel ? previousRow[col - bytesPerPixel] : 0;
            let value = raw;
            if (filterType === 1) {
                value = (raw + left) & 0xff;
            } else if (filterType === 2) {
                value = (raw + up) & 0xff;
            } else if (filterType === 3) {
                value = (raw + Math.floor((left + up) / 2)) & 0xff;
            } else if (filterType === 4) {
                value = (raw + paethPredictor(left, up, upLeft)) & 0xff;
            } else if (filterType !== 0) {
                throw new Error(`Unsupported PNG filter type: ${filterType}`);
            }
            currentRow[col] = value;
        }
        readOffset += stride;

        const outRowBase = row * width * 4;
        for (let pixelX = 0; pixelX < width; pixelX += 1) {
            const srcOffset = pixelX * bytesPerPixel;
            const dstOffset = outRowBase + pixelX * 4;
            rgba[dstOffset] = currentRow[srcOffset];
            rgba[dstOffset + 1] = currentRow[srcOffset + 1];
            rgba[dstOffset + 2] = currentRow[srcOffset + 2];
            rgba[dstOffset + 3] = bytesPerPixel === 4 ? currentRow[srcOffset + 3] : 255;
        }
        previousRow.set(currentRow);
    }

    return { width, height, rgba };
}

export function relativeLuminance(rgb) {
    const channel = (value) => {
        const normalized = Math.max(0, Math.min(255, value)) / 255;
        return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

export function contrastRatio(lumA, lumB) {
    const bright = Math.max(lumA, lumB);
    const dark = Math.min(lumA, lumB);
    return (bright + 0.05) / (dark + 0.05);
}

function pickQuantizedBackground(samples) {
    const buckets = new Map();
    for (const sample of samples) {
        const key = `${Math.round(sample[0] / 8) * 8},${Math.round(sample[1] / 8) * 8},${Math.round(sample[2] / 8) * 8}`;
        const existing = buckets.get(key) || { count: 0, r: 0, g: 0, b: 0 };
        existing.count += 1;
        existing.r += sample[0];
        existing.g += sample[1];
        existing.b += sample[2];
        buckets.set(key, existing);
    }
    let best = null;
    for (const entry of buckets.values()) {
        if (!best || entry.count > best.count) {
            best = entry;
        }
    }
    return best ? [best.r / best.count, best.g / best.count, best.b / best.count] : [255, 255, 255];
}

function rgbToHex(rgb) {
    return (
        "#" +
        rgb
            .map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, "0"))
            .join("")
    );
}

export function collectPixelTargets(maxTargets, getStyle = node => window.getComputedStyle(node), getRect = node => node.getBoundingClientRect(), textRects, readText, surface, readOnly = false) {
    const parseRgba = (value) => {
        const match = String(value || "").match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?/i);
        if (!match) {
            return null;
        }
        return [
            Number(match[1]),
            Number(match[2]),
            Number(match[3]),
            match[4] === undefined ? 1 : Number(match[4]),
        ];
    };

    const isIgnored = (element) => {
        let current = element;
        while (current && current.nodeType === 1) {
            const raw = current.getAttribute("data-loupe-ignore");
            if (raw) {
                const tokens = raw
                    .toLowerCase()
                    .split(/[,\s]+/)
                    .filter(Boolean);
                if (tokens.includes("*") || tokens.includes("all") || tokens.includes("pixel-contrast")) {
                    return true;
                }
            }
            current = current.parentElement;
        }
        return false;
    };

    const isVisible = (element) => {
        const style = getStyle(element);
        if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity || "1") < 0.2) {
            return false;
        }
        const rect = getRect(element);
        return rect.width >= 12 && rect.height >= 12;
    };

    const describeElement = (element) => {
        const tag = element.tagName.toLowerCase();
        const cls =
            typeof element.className === "string" && element.className.trim()
                ? `.${element.className.trim().split(/\s+/).slice(0, 2).join(".")}`
                : "";
        const text = (element.innerText || element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 32);
        return text ? `${tag}${cls} "${text}"` : `${tag}${cls}`;
    };

    const buildSelector = (element) => {
        if (element.id && /^[a-zA-Z][\w-]*$/.test(element.id)) {
            return `#${element.id}`;
        }
        const parts = [];
        let current = element;
        for (let depth = 0; current && current.nodeType === 1 && current !== document.body && depth < 4; depth += 1) {
            let part = current.tagName.toLowerCase();
            if (current.id && /^[a-zA-Z][\w-]*$/.test(current.id)) {
                parts.unshift(`#${current.id}`);
                break;
            }
            const cls =
                typeof current.className === "string"
                    ? current.className.trim().split(/\s+/).filter((token) => /^[a-zA-Z_-][\w-]*$/.test(token)).slice(0, 2)
                    : [];
            if (cls.length > 0) {
                part += `.${cls.join(".")}`;
            }
            const parent = current.parentElement;
            if (parent) {
                const sameTag = Array.from(parent.children).filter((child) => child.tagName === current.tagName);
                if (sameTag.length > 1) {
                    part += `:nth-of-type(${sameTag.indexOf(current) + 1})`;
                }
            }
            parts.unshift(part);
            current = parent;
        }
        return parts.join(" > ");
    };

    const hasVisualBackdrop = (element, hitStack) => {
        let passedElement = false;
        for (const node of hitStack) {
            if (node === element || element.contains(node)) {
                passedElement = true;
                continue;
            }
            if (!passedElement) {
                continue;
            }
            if (node.matches("img, video, canvas")) {
                return true;
            }
            if (node.matches("svg")) {
                const svgRect = getRect(node);
                if (svgRect.width >= 48 && svgRect.height >= 48) {
                    return true;
                }
            }
            const style = getStyle(node);
            const bgImage = style.backgroundImage || "none";
            if (bgImage !== "none" && (bgImage.includes("url(") || bgImage.includes("gradient("))) {
                return true;
            }
            if (style.backdropFilter && style.backdropFilter !== "none") {
                return true;
            }
            const bgRgba = parseRgba(style.backgroundColor);
            if (bgRgba && bgRgba[3] >= 0.98) {
                return false;
            }
        }
        return false;
    };

    const getDirectTextRect = (element) => {
        const range = textRects ? null : document.createRange();
        let minLeft = Infinity;
        let minTop = Infinity;
        let maxRight = -Infinity;
        let maxBottom = -Infinity;
        for (let child = element.firstChild; child; child = child.nextSibling) {
            if (child.nodeType !== 3 || !child.textContent || child.textContent.trim().length < 2) {
                continue;
            }
            if (range) range.selectNodeContents(child);
            for (const rect of textRects ? textRects(child) : range.getClientRects()) {
                if (rect.width < 2 || rect.height < 2) {
                    continue;
                }
                minLeft = Math.min(minLeft, rect.left);
                minTop = Math.min(minTop, rect.top);
                maxRight = Math.max(maxRight, rect.right);
                maxBottom = Math.max(maxBottom, rect.bottom);
            }
        }
        if (!Number.isFinite(minLeft)) {
            return null;
        }
        return { left: minLeft, top: minTop, right: maxRight, bottom: maxBottom };
    };

    if (!readOnly) document.querySelectorAll("[data-loupe-pixel-id]").forEach((node) => {
        node.removeAttribute("data-loupe-pixel-id");
    });

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const candidates = document.querySelectorAll("h1, h2, h3, h4, p, a, button, span, label, li");
    const targets = [];

    const previous = maxTargets?.panels?.previous;
    const limit = maxTargets?.max ?? maxTargets;
    for (const element of candidates) {
        if (previous?.has(element)) continue;
        if (targets.length >= limit) {
            break;
        }
        const directText = readText ? readText(element) : Array.from(element.childNodes)
            .filter((node) => node.nodeType === 3)
            .map((node) => node.textContent.trim())
            .join(" ")
            .trim();
        if (directText.length < 3) {
            continue;
        }
        const textRect = getDirectTextRect(element);
        if (!textRect) {
            continue;
        }
        if (textRect.bottom <= 0 || textRect.top >= viewportHeight || textRect.right <= 0 || textRect.left >= viewportWidth) {
            continue;
        }
        if (element.disabled || element.closest('[disabled], [aria-disabled="true"], input, textarea, select, code, pre')) {
            continue;
        }
        if (isIgnored(element) || !isVisible(element)) {
            continue;
        }
        if (typeof element.getAnimations === "function" && element.getAnimations().some((animation) => animation.playState === "running")) {
            continue;
        }
        const style = getStyle(element);
        const fgRgba = parseRgba(style.color);
        if (!fgRgba || fgRgba[3] < 0.2) {
            continue;
        }
        // Check self background-image or backdrop layers behind the text center.
        const selfBgImage = style.backgroundImage || "none";
        const selfHasGradient = selfBgImage !== "none" && (selfBgImage.includes("url(") || selfBgImage.includes("gradient("));
        const centerX = Math.max(0, Math.min(viewportWidth - 1, (textRect.left + textRect.right) / 2));
        const centerY = Math.max(0, Math.min(viewportHeight - 1, (textRect.top + textRect.bottom) / 2));
        const stack = selfHasGradient ? null : document.elementsFromPoint(centerX,centerY);
        const topNode = stack ? stack[0] : document.elementFromPoint(centerX,centerY);
        if (!topNode || (topNode !== element && !element.contains(topNode) && !topNode.contains(element))) {
            continue;
        }
        if (stack && !hasVisualBackdrop(element, stack)) {
            continue;
        }

        const pixelId = String(targets.length + 1);
        if (!readOnly) element.setAttribute("data-loupe-pixel-id", pixelId);
        const fontSize = parseFloat(style.fontSize) || 16;
        const fontWeight = parseInt(style.fontWeight, 10) || 400;
        const isLarge = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        targets.push({
            ...(surface ? {surface:surface(element,textRect),documentTop:textRect.top+scrollY,
                documentBottom:textRect.bottom+scrollY} : {}),
            id: pixelId,
            element: describeElement(element),
            selector: buildSelector(element),
            fontSize: Math.round(fontSize * 10) / 10,
            fontWeight,
            isLarge,
            fgRgb: [fgRgba[0], fgRgba[1], fgRgba[2]],
            rect: {
                left: Math.max(0, textRect.left - 2),
                top: Math.max(0, textRect.top - 2),
                right: Math.min(viewportWidth, textRect.right + 2),
                bottom: Math.min(viewportHeight, textRect.bottom + 2),
            },
        });
    }

    return { targets, viewportWidth, viewportHeight, ...(surface ? {offsetY:scrollY} : {}) };
}

export async function collectMediaBackedTextTargets(page) {
    return page.evaluate(collectPixelTargets, MAX_PIXEL_TARGETS);
}

export async function runDualCapturePixelContrast(page, ignoreRuleSet = new Set(), prepared) {
    const empty = { findings: [], warnings: [], highlightBoxes: [], checked: 0 };
    if (ignoreRuleSet && ignoreRuleSet.has("pixel-contrast")) {
        return empty;
    }

    const collected = prepared ?? await collectMediaBackedTextTargets(page).catch(() => null);
    if (!collected || !Array.isArray(collected.targets) || collected.targets.length === 0) {
        return empty;
    }

    let beforeBuffer = null;
    let afterBuffer = null;
    const screenshot = { type: "png", animations: "disabled" };
    // Keep the origin and horizontal scale fixed. Include the last sampled
    // row even when just a sliver of a label remains at the top edge.
    const height = Math.ceil(Math.max(...collected.targets.map(t=>t.rect.bottom)))+2;
    if (collected.offsetY !== undefined && height < collected.viewportHeight/3) {
        screenshot.clip = {x:0,y:0,width:collected.viewportWidth,height};
    }
    try {
        beforeBuffer = await page.screenshot(screenshot);
        await page.evaluate(() => {
            const style = document.createElement("style");
            style.setAttribute("data-loupe-pixel-probe", "1");
            style.textContent =
                "[data-loupe-pixel-id]{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important;}";
            document.head.appendChild(style);
            return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        afterBuffer = await page.screenshot(screenshot);
    } catch {
        return empty;
    } finally {
        await page
            .evaluate(() => {
                document.querySelectorAll('style[data-loupe-pixel-probe="1"]').forEach((node) => node.remove());
                document.querySelectorAll("[data-loupe-pixel-id]").forEach((node) => node.removeAttribute("data-loupe-pixel-id"));
            })
            .catch(() => {});
    }

    let beforePng;
    let afterPng;
    try {
        beforePng = decodePngBuffer(beforeBuffer);
        afterPng = decodePngBuffer(afterBuffer);
    } catch {
        return empty;
    }

    if (beforePng.width !== afterPng.width || beforePng.height !== afterPng.height) {
        return empty;
    }

    const scaleX = beforePng.width / Math.max(1, collected.viewportWidth);
    const scaleY = screenshot.clip ? scaleX : beforePng.height / Math.max(1, collected.viewportHeight);
    const backgrounds = [];
    const surfaces = {};
    // Retain sampled background colors only. Never keep screenshots or foreground pixels.
    const bands = [];
    const retain = Number.isInteger(collected.offsetY) && scaleY === 1;
    for (const target of collected.targets) {
        const x0 = Math.max(0, Math.floor(target.rect.left * scaleX));
        const y0 = Math.max(0, Math.floor(target.rect.top * scaleY));
        const x1 = Math.min(beforePng.width - 1, Math.ceil(target.rect.right * scaleX));
        const y1 = Math.min(beforePng.height - 1, Math.ceil(target.rect.bottom * scaleY));
        const bgSamples = [];
        const rows = retain && (y1-y0+1)*(x1-x0+1) <= 65536 ? [] : null;
        const stepX = Math.max(1, Math.floor((x1 - x0 + 1) / 8));

        for (let py = y0; py <= y1; py += 1) {
            const rowBase = py * beforePng.width * 4;
            const start = bgSamples.length;
            for (let px = x0; px <= x1; px += 1) {
                const offset = rowBase + px * 4;
                const rA = beforePng.rgba[offset];
                const gA = beforePng.rgba[offset + 1];
                const bA = beforePng.rgba[offset + 2];
                const rB = afterPng.rgba[offset];
                const gB = afterPng.rgba[offset + 1];
                const bB = afterPng.rgba[offset + 2];
                const delta = Math.max(Math.abs(rA - rB), Math.abs(gA - gB), Math.abs(bA - bB));
                if (delta >= GLYPH_DELTA_THRESHOLD) {
                    bgSamples.push([rB, gB, bB]);
                }
            }
            if (rows) rows.push(bgSamples.slice(start));
        }

        // Only retain measured glyph colors. Sparse fallback samples depend on the new crop.
        if (rows && rows.length) {
            const edge = [];
            // Only keep background values for the last few blank rows
            // below a measured glyph. A partially visible seed is unsafe.
            if (y0 > 0 && y1 < beforePng.height-1 && scaleX === 1 && bgSamples.length >= MIN_GLYPH_PIXELS) {
                for (let y=y1; y>=y0 && y>y1-8 && !rows[y-y0].length; y--) {
                    const start = 4*(y*beforePng.width+x0);
                    edge.unshift(afterPng.rgba.slice(start,start+4*(x1-x0+1)));
                }
            }
            bands.push({top:y0+collected.offsetY,rows,edge});
        }
        if (bgSamples.length < MIN_GLYPH_PIXELS) {
            // Near-invisible text (e.g. 1.0:1 fg matching bg) yields near-zero A/B delta.
            // Sample the interior of Buffer B directly when the element is visually on top.
            const stepY = Math.max(1, Math.floor((y1 - y0 + 1) / 6));
            for (let py = y0; py <= y1; py += stepY) {
                const rowBase = py * beforePng.width * 4;
                for (let px = x0; px <= x1; px += stepX) {
                    const offset = rowBase + px * 4;
                    bgSamples.push([afterPng.rgba[offset], afterPng.rgba[offset + 1], afterPng.rgba[offset + 2]]);
                }
            }
            if (bgSamples.length === 0) {
                continue;
            }
        }

        const backgroundRgb = pickQuantizedBackground(bgSamples);
        backgrounds.push([target,backgroundRgb]);
        if (target.surface && backgroundRgb.join(",") === target.surface &&
            bgSamples.every(sample=>sample.every((channel,i)=>channel===backgroundRgb[i]))) {
            surfaces[target.surface] = backgroundRgb;
        }
    }
    const result = scorePixelTargets(backgrounds,surfaces);
    if (collected.offsetY !== undefined) {
        result.offsetY = collected.offsetY;
        if (bands.length === collected.targets.length) result.bands = bands;
    }
    return result;
}

export function reusePixelContrast(capture,collected) {
    if (!capture || capture.offsetY === collected.offsetY) return capture;
    if (!capture.bands || !Number.isInteger(collected.offsetY) || capture.bands.length !== collected.targets.length) return null;
    const backgrounds = [];
    for (const [index,target] of collected.targets.entries()) {
        const {top,rows} = capture.bands[index];
        if (target.rect.bottom-target.rect.top < 8) return null;
        const start = Math.floor(target.rect.top) + collected.offsetY - top;
        const end = Math.min(collected.viewportHeight-1,Math.ceil(target.rect.bottom)) + collected.offsetY - top;
        if (start < 0 || end >= rows.length) return null;
        const samples = rows.slice(start,end+1).flat();
        if (samples.length < MIN_GLYPH_PIXELS) return null;
        backgrounds.push([target,pickQuantizedBackground(samples)]);
    }
    return {...scorePixelTargets(backgrounds,capture.surfaces),bands:capture.bands,offsetY:collected.offsetY};
}

// No glyph remains in the crop. The full probe uses its sparse background
// grid here. Re-read the current pixels because a gradient can dither again
// after scrolling. Reject any new ink or changed layer before scoring.
export async function sampleExposedEdge(page,capture,collected) {
    if (!capture?.bands || !Number.isInteger(collected.offsetY) ||
        capture.bands.length !== collected.targets.length || !collected.targets.length) return null;
    const strips = [];
    let height = 0;
    for (const [index,target] of collected.targets.entries()) {
        const {top,rows,edge} = capture.bands[index];
        const end = Math.ceil(target.rect.bottom);
        if (target.rect.top !== 0 || !edge || end >= edge.length ||
            end+collected.offsetY !== top+rows.length-1) return null;
        strips.push(edge.slice(-end-1));
        height = Math.max(height,end+1);
    }
    let png;
    let probe;
    try {
        const selectors = collected.targets.map(target=>target.selector);
        // Match the full probe's background pass, including the repaint
        // triggered by hiding text on a composited gradient.
        probe = await page.evaluateHandle(list=>{
            if (!list.every(selector=>document.querySelectorAll(selector).length===1)) return null;
            const style = document.createElement("style");
            style.setAttribute("data-loupe-pixel-probe","1");
            style.textContent = list.join(",")+"{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important;}";
            document.head.appendChild(style);
            return style;
        },selectors);
        if (!probe.asElement()) return null;
        png = decodePngBuffer(await page.screenshot({type:"png",animations:"disabled",
            clip:{x:0,y:0,width:collected.viewportWidth,height}}));
    } catch {
        return null;
    } finally {
        if (probe) {
            await probe.evaluate(style=>style?.remove()).catch(()=>{});
            await probe.dispose().catch(()=>{});
        }
    }
    if (png.width !== collected.viewportWidth || png.height !== height) return null;
    const backgrounds = [];
    for (const [index,target] of collected.targets.entries()) {
        const left = Math.floor(target.rect.left);
        const samples = [];
        for (const [y,line] of strips[index].entries()) {
            const start = (y*png.width+left)*4;
            const step = 4*Math.max(1,Math.floor(line.length/32));
            for (let x=0;x<line.length;x+=4) {
                for (let channel=0;channel<3;channel++) {
                    const value = png.rgba[start+x+channel];
                    if (Math.abs(value-line[x+channel])>2) return null;
                }
                if (x%step===0) samples.push(png.rgba.subarray(start+x,start+x+3));
            }
        }
        backgrounds.push([target,pickQuantizedBackground(samples)]);
    }
    return {...scorePixelTargets(backgrounds,capture.surfaces),bands:capture.bands,offsetY:collected.offsetY};
}

export function scorePixelTargets(backgrounds,surfaces) {
    const findings = [];
    const warnings = [];
    const highlightBoxes = [];
    for (const [target,backgroundRgb] of backgrounds) {
        const bgLum = relativeLuminance(backgroundRgb);
        const fgLum = relativeLuminance(target.fgRgb);
        const ratio = contrastRatio(fgLum, bgLum);
        const minWarning = target.isLarge ? 3.0 : 4.5;
        const minCritical = target.isLarge ? 2.0 : 2.5;
        if (ratio >= minWarning) {
            continue;
        }

        const box = {
            left: Math.round(target.rect.left),
            top: Math.round(target.rect.top),
            width: Math.max(1, Math.round(target.rect.right - target.rect.left)),
            height: Math.max(1, Math.round(target.rect.bottom - target.rect.top)),
        };
        const entry = {
            kind: "pixel-contrast",
            element: target.element,
            selector: target.selector,
            box,
            message: `Rendered pixel contrast ${ratio.toFixed(2)}:1 (min ${minWarning}:1 for ${Math.round(target.fontSize)}px text, fg ${rgbToHex(target.fgRgb)} on bg ${rgbToHex(backgroundRgb)})`,
        };
        if (ratio < minCritical) {
            findings.push(entry);
            highlightBoxes.push({ label: "PIXEL-CR", ...box });
        } else {
            warnings.push(entry);
        }
    }

    return {
        findings,
        warnings,
        highlightBoxes,
        checked: backgrounds.length,
        surfaces,
    };
}
