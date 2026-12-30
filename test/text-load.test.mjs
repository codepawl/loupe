import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseArguments, runProbe, textLoadWarnings } from "../src/index.mjs";

function writeTempHtml(name, html) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "loupe-text-load-"));
    const file = path.join(dir, name);
    fs.writeFileSync(file, html, "utf8");
    return { dir, file };
}

test("CLI parses --text-load and --no-text-load", () => {
    const on = parseArguments(["page.html", "--text-load"]);
    assert.equal(on.textLoad, true);
    const off = parseArguments(["page.html", "--no-text-load"]);
    assert.equal(off.textLoad, false);
});

test("textLoad detects over-budget wordy cards, long paragraph, and 3+ repeated text-only cards", async () => {
    const { dir, file } = writeTempHtml(
        "slop.html",
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
        body{margin:0;padding:24px;font-family:sans-serif;background:#fff;color:#111}
        .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
        .card{border:1px solid #ddd;border-radius:8px;padding:16px;background:#fafafa}
        </style></head><body>
        <h1>Welcome to our complete platform for building modern products faster together</h1>
        <p>This introductory paragraph intentionally carries far more than twenty five words so that the built-in text load evaluator flags both prose length and missing visual proof across the opening screen.</p>
        <div class="grid">
          <div class="card"><h3>Fast</h3><p>Ship reliable web experiences quickly with zero friction and total confidence for every single team member.</p></div>
          <div class="card"><h3>Simple</h3><p>Keep your entire workflow clear and effortless using straightforward controls designed around everyday developer needs.</p></div>
          <div class="card"><h3>Scale</h3><p>Grow smoothly from your very first prototype to global production traffic without rewriting core infrastructure.</p></div>
        </div>
        </body></html>`
    );
    try {
        const resultDefault = await runProbe({
            file,
            viewports: [{ name: "desktop", width: 1280, height: 800 }],
            noScreenshots: true,
            noReceipt: true,
        });
        const baseDefault = resultDefault.viewports[0].base;
        assert.ok(baseDefault.textLoad, "base.textLoad is always populated");
        assert.equal(baseDefault.textLoad.verdict, "over budget");
        assert.ok(baseDefault.textLoad.repeatedCardGroups.length >= 1);
        assert.ok(baseDefault.textLoad.longParagraphs.length >= 1);
        assert.equal(
            baseDefault.warnings.filter((w) => w.kind === "text-load").length,
            0,
            "default textLoad:false does not emit warnings"
        );

        const resultFlagged = await runProbe({
            file,
            viewports: [{ name: "desktop", width: 1280, height: 800 }],
            textLoad: true,
            noScreenshots: true,
            noReceipt: true,
        });
        const warnings = resultFlagged.viewports[0].base.warnings.filter((w) => w.kind === "text-load");
        assert.equal(warnings.length, resultFlagged.viewports[0].base.textLoad.flags.length);
        assert.ok(warnings.length >= 3);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

test("textLoad passes a visual-led page within budget", async () => {
    const { dir, file } = writeTempHtml(
        "clean.html",
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
        body{margin:0;padding:32px;font-family:sans-serif;background:#fff;color:#111}
        </style></head><body>
        <h1>Build faster</h1>
        <p>Live DOM checks in one command.</p>
        <svg width="320" height="180" viewBox="0 0 320 180" role="img" aria-label="Sample chart">
          <rect x="0" y="0" width="320" height="180" fill="#f4f4f5"/>
          <rect x="32" y="96" width="48" height="64" fill="#18181b"/>
          <rect x="112" y="64" width="48" height="96" fill="#18181b"/>
          <rect x="192" y="40" width="48" height="120" fill="#18181b"/>
        </svg>
        </body></html>`
    );
    try {
        const result = await runProbe({
            file,
            viewports: [{ name: "desktop", width: 1280, height: 800 }],
            textLoad: true,
            noScreenshots: true,
            noReceipt: true,
        });
        const tl = result.viewports[0].base.textLoad;
        assert.equal(tl.verdict, "within budget", `unexpected flags: ${tl.flags.join("; ")}`);
        assert.equal(tl.flags.length, 0);
        assert.equal(textLoadWarnings(tl).length, 0);
        assert.equal(result.viewports[0].base.warnings.filter((w) => w.kind === "text-load").length, 0);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});
