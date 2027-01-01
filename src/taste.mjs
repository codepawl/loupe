import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function resolveTasteBankDirectory(explicitDirectory = "") {
    if (explicitDirectory && String(explicitDirectory).trim()) {
        return path.resolve(String(explicitDirectory).trim());
    }
    if (process.env.LOUPE_TASTE_BANK && process.env.LOUPE_TASTE_BANK.trim()) {
        return path.resolve(process.env.LOUPE_TASTE_BANK.trim());
    }
    return path.join(os.homedir(), ".loupe", "taste-bank");
}

function bankPaths(bankDirectory) {
    const resolved = resolveTasteBankDirectory(bankDirectory);
    return {
        bankDir: resolved,
        imagesDir: path.join(resolved, "images"),
        bankFile: path.join(resolved, "bank.jsonl"),
    };
}

export function initTasteBank(explicitDirectory = "") {
    const { bankDir, imagesDir, bankFile } = bankPaths(explicitDirectory);
    const created = !fs.existsSync(bankFile);
    fs.mkdirSync(imagesDir, { recursive: true });
    if (!fs.existsSync(bankFile)) {
        fs.writeFileSync(bankFile, "", "utf8");
    }
    return { bankDir, bankFile, imagesDir, created };
}

function generateEntryId() {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, "0");
    const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
    const suffix = crypto.randomBytes(2).toString("hex");
    return `${stamp}-${suffix}`;
}

function normalizeTags(rawTags) {
    if (!rawTags) {
        return [];
    }
    const list = Array.isArray(rawTags) ? rawTags : String(rawTags).split(",");
    const seen = new Set();
    const normalized = [];
    for (const item of list) {
        const cleaned = String(item || "").trim().toLowerCase();
        if (cleaned && !seen.has(cleaned)) {
            seen.add(cleaned);
            normalized.push(cleaned);
        }
    }
    return normalized;
}

function readRawEntries(bankFile) {
    if (!fs.existsSync(bankFile)) {
        return [];
    }
    const content = fs.readFileSync(bankFile, "utf8");
    const entries = [];
    for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) {
            continue;
        }
        try {
            const parsed = JSON.parse(trimmed);
            if (parsed && typeof parsed === "object" && parsed.id && parsed.winImg) {
                entries.push(parsed);
            }
        } catch {
            // Skip malformed JSONL line without aborting bank queries.
        }
    }
    return entries;
}

function resolveEntryPaths(bankDir, entry) {
    return {
        ...entry,
        winPath: path.join(bankDir, ...entry.winImg.split("/")),
        losePath: entry.loseImg ? path.join(bankDir, ...entry.loseImg.split("/")) : null,
    };
}

export function addTasteEntry({
    bankDir: explicitDirectory = "",
    winPath,
    losePath = "",
    note,
    archetype = "general",
    scope = "general",
    tags = [],
} = {}) {
    if (!winPath || !fs.existsSync(path.resolve(winPath))) {
        throw new Error(`Winning image not found: ${winPath || "(empty)"}`);
    }
    const resolvedLose = losePath ? path.resolve(losePath) : "";
    if (resolvedLose && !fs.existsSync(resolvedLose)) {
        throw new Error(`Losing image not found: ${losePath}`);
    }
    const cleanedNote = String(note || "").trim();
    if (!cleanedNote) {
        throw new Error("A short rationale (--note) is required for every taste entry.");
    }

    const { bankDir, imagesDir, bankFile } = initTasteBank(explicitDirectory);
    const id = generateEntryId();
    const resolvedWin = path.resolve(winPath);
    const winExtension = path.extname(resolvedWin).toLowerCase() || ".png";
    const winRelative = `images/${id}-win${winExtension}`;
    fs.copyFileSync(resolvedWin, path.join(imagesDir, `${id}-win${winExtension}`));

    let loseRelative = null;
    if (resolvedLose) {
        const loseExtension = path.extname(resolvedLose).toLowerCase() || ".png";
        loseRelative = `images/${id}-lose${loseExtension}`;
        fs.copyFileSync(resolvedLose, path.join(imagesDir, `${id}-lose${loseExtension}`));
    }

    const entry = {
        id,
        date: new Date().toISOString(),
        scope: String(scope || "general").trim().toLowerCase() || "general",
        archetype: String(archetype || "general").trim().toLowerCase() || "general",
        winImg: winRelative,
        loseImg: loseRelative,
        note: cleanedNote,
        tags: normalizeTags(tags),
    };
    fs.appendFileSync(bankFile, JSON.stringify(entry) + "\n", "utf8");
    return resolveEntryPaths(bankDir, entry);
}

export function queryTasteBank({
    bankDir: explicitDirectory = "",
    archetype = "",
    scope = "",
    limit = 3,
} = {}) {
    const { bankDir, bankFile } = bankPaths(explicitDirectory);
    const rawEntries = readRawEntries(bankFile);
    const targetArchetype = String(archetype || "").trim().toLowerCase();
    const targetScope = String(scope || "").trim().toLowerCase();
    const parsedLimit = Math.max(1, Number.isInteger(limit) ? limit : Number(limit) || 3);

    const scored = rawEntries.map((entry, index) => {
        const entryArchetype = String(entry.archetype || "general").toLowerCase();
        const entryScope = String(entry.scope || "general").toLowerCase();
        let score = 0;
        if (targetScope && entryScope === targetScope && targetArchetype && entryArchetype === targetArchetype) {
            score = 4;
        } else if (targetArchetype && entryArchetype === targetArchetype) {
            score = 2;
        } else if (targetScope && entryScope === targetScope) {
            score = 1;
        }
        return { entry, score, index };
    });

    scored.sort((left, right) => {
        if (right.score !== left.score) {
            return right.score - left.score;
        }
        const rightTime = Date.parse(right.entry.date || "") || 0;
        const leftTime = Date.parse(left.entry.date || "") || 0;
        if (rightTime !== leftTime) {
            return rightTime - leftTime;
        }
        return right.index - left.index;
    });

    const matches = scored.slice(0, parsedLimit).map((item) => resolveEntryPaths(bankDir, item.entry));
    return { bankDir, total: rawEntries.length, entries: matches };
}

export function listTasteBank(explicitDirectory = "") {
    const { bankDir, bankFile } = bankPaths(explicitDirectory);
    const rawEntries = readRawEntries(bankFile);
    const byScope = {};
    const byArchetype = {};
    for (const entry of rawEntries) {
        const scopeKey = entry.scope || "general";
        const archetypeKey = entry.archetype || "general";
        byScope[scopeKey] = (byScope[scopeKey] || 0) + 1;
        byArchetype[archetypeKey] = (byArchetype[archetypeKey] || 0) + 1;
    }
    return {
        bankDir,
        total: rawEntries.length,
        byScope,
        byArchetype,
        entries: rawEntries.map((entry) => resolveEntryPaths(bankDir, entry)),
    };
}

function escapeHtml(text) {
    return String(text || "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
}

export function buildVariantReviewHtml({
    variants,
    labels = [],
    outPath,
    title = "Variant Review",
} = {}) {
    if (!Array.isArray(variants) || variants.length < 2) {
        throw new Error("Provide at least 2 variant image paths to build a review harness.");
    }
    if (!outPath || !String(outPath).trim()) {
        throw new Error("Provide an output HTML path (--out).");
    }
    const resolvedOut = path.resolve(String(outPath));
    const outputDirectory = path.dirname(resolvedOut);
    fs.mkdirSync(outputDirectory, { recursive: true });

    const items = variants.map((variantPath, index) => {
        const resolvedSource = path.resolve(variantPath);
        if (!fs.existsSync(resolvedSource)) {
            throw new Error(`Variant image not found: ${variantPath}`);
        }
        const label = labels[index] ? String(labels[index]).trim() : `Variant ${index + 1}`;
        const relativePath = path.relative(outputDirectory, resolvedSource).replaceAll("\\", "/");
        return {
            index,
            key: String(index + 1),
            label,
            file: relativePath.startsWith(".") ? relativePath : `./${relativePath}`,
            sourcePath: resolvedSource,
        };
    });

    const serializedItems = JSON.stringify(items).replaceAll("</script", "<\\/script");
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #111114; color: #f4f4f5; font-family: 'Pawl Sans', ui-sans-serif, system-ui, -apple-system, sans-serif; }
  .stage { min-height: 100vh; display: flex; flex-direction: column; align-items: center; padding: 20px 20px 128px; }
  .meta { width: 100%; max-width: 1440px; display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; font-size: 13px; color: #a1a1aa; }
  .meta strong { color: #f4f4f5; font-weight: 500; }
  .frame { width: 100%; max-width: 1440px; display: flex; justify-content: center; overflow: auto; }
  .frame img { display: block; max-width: 100%; height: auto; border-radius: 6px; box-shadow: 0 0 0 1px rgba(255,255,255,0.12); background: #ffffff; }
  .frame.zoom-native img { max-width: none; }
  .command { width: 100%; max-width: 1440px; margin-top: 14px; padding: 10px 12px; border-radius: 8px; background: rgba(255,255,255,0.06); color: #e4e4e7; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-x: auto; white-space: nowrap; }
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
    <div><strong id="variant-label">Variant</strong> <span>${escapeHtml(title)}</span></div>
    <div>Keys: 1-${items.length}, ArrowLeft/ArrowRight, Z Fit/1:1</div>
  </div>
  <div id="frame" class="frame"><img id="preview" alt="Variant preview" /></div>
  <div class="command" id="record-cmd"></div>
</div>
<nav class="picker" id="picker" aria-label="Variants"></nav>
<script>
const VARIANTS = ${serializedItems};
let activeIndex = 0;
let zoomNative = false;
const preview = document.getElementById("preview");
const labelElement = document.getElementById("variant-label");
const commandElement = document.getElementById("record-cmd");
const frame = document.getElementById("frame");
const picker = document.getElementById("picker");

function selectVariant(index) {
  activeIndex = (index + VARIANTS.length) % VARIANTS.length;
  const current = VARIANTS[activeIndex];
  const other = VARIANTS[(activeIndex + 1) % VARIANTS.length];
  preview.src = current.file;
  preview.alt = current.label;
  labelElement.textContent = current.label;
  commandElement.textContent = 'loupe taste add --win "' + current.sourcePath + '" --lose "' + other.sourcePath + '" --note "<why this wins>"';
  picker.querySelectorAll("button[data-index]").forEach((button) => {
    button.dataset.active = String(Number(button.dataset.index) === activeIndex);
  });
}

VARIANTS.forEach((item, index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.index = String(index);
  button.textContent = item.label;
  button.addEventListener("click", () => selectVariant(index));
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
  if (key === "z") zoomButton.click();
  else if (key === "arrowright") selectVariant(activeIndex + 1);
  else if (key === "arrowleft") selectVariant(activeIndex - 1);
  else if (/^[1-9]$/.test(key)) {
    const target = Number(key) - 1;
    if (target < VARIANTS.length) selectVariant(target);
  }
});

selectVariant(0);
</script>
</body>
</html>
`;
    fs.writeFileSync(resolvedOut, html, "utf8");
    return { outPath: resolvedOut, count: items.length, variants: items };
}
