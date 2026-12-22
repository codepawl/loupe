import fs from "node:fs";
import path from "node:path";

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
        for (const rect of rects) {
            const box = document.createElement("div");
            box.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${Math.max(rect.width, 8)}px;height:${Math.max(rect.height, 8)}px;border:2px solid #ef4444;background:rgba(239,68,68,0.16);box-sizing:border-box;`;
            const tag = document.createElement("span");
            tag.textContent = rect.label;
            tag.style.cssText = "position:absolute;left:0;top:-16px;background:#ef4444;color:#fff;font:600 10px/14px monospace;padding:1px 4px;";
            box.append(tag);
            overlay.append(box);
        }
        document.body.append(overlay);
    }, boxes);
    await page.screenshot({ path: outputPath });
    await page.evaluate(() => {
        const existing = document.getElementById("__loupe-overlay");
        if (existing) {
            existing.remove();
        }
    });
}
