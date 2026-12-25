---
name: loupe
description: Run zero-selector headless Chromium UI/UX checks (layout, contrast, spacing, backdrop gaps, focus, wrapping, bloat, optional axe-core a11y, and HiDPI proof packs) on web apps and HTML files. Use after frontend edits or when auditing responsive pages.
---

# loupe

Zero-selector rendered UI/UX probe for AI coding agents. Checks real Chromium geometry, interactive states, dark/light themes, and rendered pixels without project-specific selectors.

## Quick start (zero install, preferred)

Use the CLI directly instead of loading MCP schemas when shell access is available:

```bash
npx -y @codepawlhq/loupe http://127.0.0.1:5173 --format agent
npx -y @codepawlhq/loupe path/to/index.html --format agent
```

Exit codes: `0` pass, `1` findings (or warnings with `--strict-warnings`), `2` invalid input or launch error.

## Key flags

- `--preset responsive`: tests `1440x900`, `1920x1080`, `768x1024` (touch), `390x844` (touch), and `320x568` (touch).
- `--proof [dir] [--out <dir>] [--before <prev>] [--themes light,dark] [--dpr 2]`: writes HiDPI crops, state strip, `proof-sheet.png`, `diff-pair.png` (`pixelDiff`), `manifest.json` (`pixelContrast`), and `review.html` (auto temp dir if `[dir]` is omitted).
- `--storage-state <file>` / `--header "Key: Value"`: probes authenticated pages and custom API headers.
- `--format agent|text|json|github|sarif`: emits compact agent output (with CDP `css:` winning rule blame on failures), GitHub PR annotations, or SARIF 2.1.0.
- `--a11y`: runs opt-in `axe-core` audit (install optional `axe-core` devDep). Ignore individual rules with `--ignore-rule a11y:<rule-id>`.
- `--slop-copy`: warns on generic AI marketing clichés (auto-enabled in `--preset landing`).
- `--stress`: expands visible text by `1.5x` to expose wrapping/overflow regressions.
- `--baseline <file>` / `--save-baseline <file>`: fails on new findings or chrome/button/pill bloat.
- `--daemon`: reuses a persistent warm Chromium daemon (`loupe daemon start|status|stop`).
- `--crawl` / `--no-crawl`: toggles interactive crawling (`--no-crawl` checks initial paint only).
- `--ignore-rule <ids>` / `--ignore-url <patterns>`: suppresses expected noise (`data-loupe-ignore="rule"` suppresses inline on elements).

## Optional MCP mode

For sandboxed clients without shell access, configure `loupe mcp`:

```json
{
  "mcpServers": {
    "loupe": {
      "command": "npx",
      "args": ["-y", "@codepawlhq/loupe", "mcp"]
    }
  }
}
```

Tools exposed: `probe_ui`, `diff_ui_baseline`, `taste_bank`, `loupe_daemon`.
