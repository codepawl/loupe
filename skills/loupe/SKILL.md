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
- `--proof <dir> [--before <prev>] [--themes light,dark] [--dpr 2]`: writes HiDPI crops, state strip, `proof-sheet.png`, `diff-pair.png` (`pixelDiff`), `manifest.json` (`pixelContrast`), and `review.html`.
- `--a11y`: runs opt-in `axe-core` audit (install optional `axe-core` devDep). Ignore individual rules with `--ignore-rule a11y:<rule-id>`.
- `--slop-copy`: warns on generic AI marketing clichés (auto-enabled in `--preset landing`).
- `--stress`: expands visible text by `1.5x` to expose wrapping/overflow regressions.
- `--baseline <file>` / `--save-baseline <file>`: fails on new findings or chrome/button/pill bloat.
- `--daemon`: reuses a persistent warm Chromium daemon (`loupe daemon start|status|stop`).
- `--no-crawl`: initial paint only for fastest edit loops.
- `--ignore-rule <ids>` / `--ignore-url <patterns>`: suppresses expected noise.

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
