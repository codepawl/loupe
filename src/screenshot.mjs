import fs from "node:fs";
import path from "node:path";

function computeCropClip(boxes, viewportSize) {
    if (!Array.isArray(boxes) || boxes.length === 0 || !viewportSize) {
        return null;
    }
    const { width: viewportWidth, height: viewportHeight } = viewportSize;
    let minLeft = Infinity;
    let minTop = Infinity;
    let maxRight = -Infinity;
    let maxBottom = -Infinity;
    let validCount = 0;

    for (const rect of boxes) {
        const left = Math.max(0, Math.floor(rect.left));
        const top = Math.max(0, Math.floor(rect.top));
        const right = Math.min(viewportWidth, Math.ceil(rect.left + Math.max(rect.width, 8)));
        const bottom = Math.min(viewportHeight, Math.ceil(rect.top + Math.max(rect.height, 8)));
        if (right <= left || bottom <= top) {
            continue;
        }
        validCount += 1;
        minLeft = Math.min(minLeft, left);
        minTop = Math.min(minTop, top);
        maxRight = Math.max(maxRight, right);
        maxBottom = Math.max(maxBottom, bottom);
    }

    if (validCount === 0) {
        return null;
    }

    const marginX = 120;
    const marginY = 100;
    const minCropWidth = Math.min(360, viewportWidth);
    const minCropHeight = Math.min(220, viewportHeight);

    let cropLeft = Math.max(0, minLeft - marginX);
    let cropTop = Math.max(0, minTop - marginY);
    let cropRight = Math.min(viewportWidth, maxRight + marginX);
    let cropBottom = Math.min(viewportHeight, maxBottom + marginY);

    if (cropRight - cropLeft < minCropWidth) {
        const extra = Math.ceil((minCropWidth - (cropRight - cropLeft)) / 2);
        cropLeft = Math.max(0, cropLeft - extra);
        cropRight = Math.min(viewportWidth, cropLeft + minCropWidth);
        if (cropRight - cropLeft < minCropWidth) {
            cropLeft = Math.max(0, cropRight - minCropWidth);
        }
    }
    if (cropBottom - cropTop < minCropHeight) {
        const extra = Math.ceil((minCropHeight - (cropBottom - cropTop)) / 2);
        cropTop = Math.max(0, cropTop - extra);
        cropBottom = Math.min(viewportHeight, cropTop + minCropHeight);
        if (cropBottom - cropTop < minCropHeight) {
            cropTop = Math.max(0, cropBottom - minCropHeight);
        }
    }

    const clipWidth = Math.max(1, cropRight - cropLeft);
    const clipHeight = Math.max(1, cropBottom - cropTop);
    const areaRatio = (clipWidth * clipHeight) / Math.max(1, viewportWidth * viewportHeight);
    if (areaRatio >= 0.65) {
        return null;
    }

    return { x: cropLeft, y: cropTop, width: clipWidth, height: clipHeight };
}

function deriveCropPath(outputPath) {
    const extension = path.extname(outputPath);
    if (!extension) {
        return `${outputPath}-crop.png`;
    }
    return `${outputPath.slice(0, -extension.length)}-crop${extension}`;
}

export async function saveAnnotatedScreenshot(page, boxes, outputPath) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    await page.evaluate((rects) => {
        const existing = document.getElementById("__loupe-overlay");
        if (existing) {
            existing.remove();
        }
        const overlay = document.createElement("div");
        overlay.id = "__loupe-overlay";
        overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483647;";
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;
        const placedTags = [];

        rects.forEach((rect, index) => {
            const boxWidth = Math.max(rect.width, 8);
            const boxHeight = Math.max(rect.height, 8);
            const isTintSensitive = rect.label === "CONTRAST" || rect.label === "SIZE";
            const fillColor = isTintSensitive ? "transparent" : "rgba(239,68,68,0.14)";
            const box = document.createElement("div");
            box.style.cssText = `position:fixed;z-index:1;left:${rect.left}px;top:${rect.top}px;width:${boxWidth}px;height:${boxHeight}px;border:2px solid #ef4444;background:${fillColor};box-sizing:border-box;`;
            overlay.append(box);

            const tag = document.createElement("span");
            tag.textContent = `#${index + 1} ${rect.label}`;
            tag.style.cssText = "position:fixed;z-index:2;background:#ef4444;color:#fff;font:600 10px/14px monospace;padding:1px 4px;white-space:nowrap;border-radius:2px;";
            overlay.append(tag);

            const tagWidth = Math.max(32, tag.textContent.length * 6.5 + 8);
            const tagHeight = 16;
            let tagLeft = Math.max(2, Math.min(viewportWidth - tagWidth - 2, rect.left));
            const preferAbove = rect.top >= tagHeight + 2;
            let tagTop = preferAbove ? rect.top - tagHeight - 1 : Math.min(viewportHeight - tagHeight - 2, rect.top + boxHeight + 2);

            for (let attempt = 0; attempt < 6; attempt += 1) {
                const candidate = { left: tagLeft, top: tagTop, right: tagLeft + tagWidth, bottom: tagTop + tagHeight };
                const hit = placedTags.find(
                    (placed) =>
                        candidate.left < placed.right + 2 &&
                        candidate.right > placed.left - 2 &&
                        candidate.top < placed.bottom + 2 &&
                        candidate.bottom > placed.top - 2
                );
                if (!hit) {
                    break;
                }
                const rightNudge = hit.right + 4;
                if (rightNudge + tagWidth <= viewportWidth - 2) {
                    tagLeft = rightNudge;
                } else {
                    tagLeft = Math.max(2, Math.min(viewportWidth - tagWidth - 2, rect.left));
                    const flippedTop = rect.top + boxHeight + 2 + (attempt + 1) * (tagHeight + 2);
                    if (flippedTop + tagHeight <= viewportHeight - 2) {
                        tagTop = flippedTop;
                    }
                }
            }
            tag.style.left = `${Math.round(tagLeft)}px`;
            tag.style.top = `${Math.round(tagTop)}px`;
            placedTags.push({ left: tagLeft, top: tagTop, right: tagLeft + tagWidth, bottom: tagTop + tagHeight });
        });
        document.body.append(overlay);
    }, boxes);

    let cropPath = null;
    try {
        await page.screenshot({ path: outputPath });
        const viewportSize = page.viewportSize();
        const clip = computeCropClip(boxes, viewportSize);
        if (clip) {
            cropPath = deriveCropPath(outputPath);
            await page.screenshot({ path: cropPath, clip });
        }
    } finally {
        await page.evaluate(() => {
            const existing = document.getElementById("__loupe-overlay");
            if (existing) {
                existing.remove();
            }
        }).catch(() => {});
    }

    return { overview: outputPath, crop: cropPath };
}
