# CLI Reference

`loupe` inspects rendered web pages from URLs or local HTML files with zero project selectors. Pass multiple targets in one command to share one Chromium browser instance.

```sh
loupe <url-or-file>... [options]
loupe (--url <url> | --file <html-path>)... [options]
loupe daemon <start|status|stop>
loupe taste <init|add|query|list|review> [options]
loupe storybook <url-or-dir> [--filter <pattern>] [--limit <N>] [options]
loupe mcp
```

Both `--flag value` and `--flag=value` forms work. Unknown flags print the closest match.

## Verify a CSS fix

1. Run `loupe index.html --format agent` to locate a blocked control.
2. Check the [five-point test](CHECKS.md#blocked-buttons) for a temporary CSS rule and the hit counts before, during and after the trial.
3. Review the overlay's purpose before editing your stylesheet.
4. Run the same command again to verify the change.

A successful trial leaves the page unchanged and the finding open. JSON reports include `finding.hitTest` when the trial succeeds. For repeated edits to independent list rows, the [Playwright session](../README.md#incremental-css-audits-experimental) can reuse an initial audit across edits.

## Capture a missed defect

Use a page that opens directly into the broken state. Run both commands from the same project. Copy the ID printed by the first command and edit the CSS before the second.

```sh
loupe miss start http://localhost:3000/settings --width 320 --height 850 --template action-clip
loupe miss finish <id> http://localhost:3000/settings --width 320 --height 850
loupe rules list
```

Both commands accept `--storage-state <path>` and `--project-dir <dir>`. For a dialog that requires clicks, use the Playwright page you already opened.

```js
import { startMiss, finishMiss, auditPage } from "@codepawlhq/loupe";

const projectDir = process.cwd();
const { id } = await startMiss(page, { projectDir, template: "action-clip" });
await page.addStyleTag({ content: "dialog footer { flex-wrap: wrap }" });
const result = await finishMiss(page, { projectDir, id });
console.log(result.gate, await auditPage(page, { projectDir }));
```

Pick a template when the page has multiple defects. The local rule file contains a fixed numeric test. loupe rejects custom scripts, selectors and text in rule files.

| Template | Trigger |
| --- | --- |
| `action-clip` | A dialog action extends at least 4 px past a horizontal clipping edge. Scrollable strips are exempt. |
| `squeezed-copy` | At least 42 characters of text beside a control occupy 8 or more lines in a column narrower than 8 em. |
| `hint-contrast` | An empty field shows placeholder text below 4.5:1 on a measurable solid background. |

Keep the same origin, viewport and UI state. loupe compares control positions in the DOM, so a redesign can require a new capture. It checks the fixed page, bundled clean cases and recent project scans. If another state matches, inspect it. For a second real bug, capture and fix that state, then pass `--also <first-id>` to the second finish command. A design preference belongs in a visual review.

Rules live in `.loupe/rules/`. Each starts as a warning. Three passing scans with matching controls and no recurrence promote it to a finding. A recurrence resets the streak. Two dismissals return a finding to warning status. Three disable it. An equivalent core report retires the local check. Use `loupe rules dismiss action-clip` or `loupe rules disable action-clip`. Counters are local to this machine and project.

Passing scans keep up to five compressed snapshots per project and origin in `~/.cache/loupe/snapshots` or under `LOUPE_CACHE_DIR`. Snapshots contain geometry, structural positions and measurements. Use `miss start --recent` with the URL to recover a matching state after a fix. After locating controls in the viewport, loupe processes up to 300 controls with a 15 ms measurement budget. Incomplete captures cannot verify fixes or advance a rule.

For an independent list, pass `{ projectDir: process.cwd() }` as the third argument to `createIncrementalAudit(page, rowSelector, options)`. Use the same options with `auditPage` when comparing results. Scrolling resets the baseline. The internal baseline comparison does not count as a second scan. If a page-wide warning depends on rows outside the working set, check `report.reason` for a full scan fallback.

Use `--no-receipt` or `LOUPE_NO_RECEIPT=1` on scans to skip history and counter updates. Active rules still run. Explicit live captures save private image crops unless you pass `--no-crops`. Review these locally. `loupe miss export <id>` writes a synthetic HTML example and a JSON rule draft to the case's export folder. It leaves out original images, URLs and text. Nothing uploads automatically.

## Optional probes

The CLI checks static field geometry by default. On scrollable pages with eligible bars, it briefly scrolls to the middle and end. Scroll listeners can run. The probe restores the initial position.

1. Run `loupe index.html --deep --format agent` to check keyboard focus and pixel contrast in opened states.
2. Run `loupe index.html --probe-inputs --format json` to compare empty, filled and cleared text fields.

The input probe loads a second page without the original credentials. It allows same-origin GET requests during setup and blocks service workers and WebSockets. It goes offline before filling up to four text fields outside forms. Use a test environment. A page that requires authentication or third-party scripts may render differently in this context.

The matching configuration keys are `deep` and `probeInputs`. Both default to `false`. The Playwright `auditPage` API inspects the current state. Use `runProbe` for the scroll, loading and interactive passes.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | All checks passed |
| `1` | Findings reported, or warnings when `--strict-warnings` is set |
| `2` | Invalid input, missing browser, or launch error |

## Core target and crawl options

| Flag | Default | Description |
| --- | --- | --- |
| `--url <url>` | none | Target HTTP or HTTPS URL to probe (repeatable). |
| `--file <html-path>` | none | Local HTML file to serve and probe (repeatable). |
| `--config <path>` | auto | Explicit path to `.louperc.json`. |
| `--no-config` | off | Skip loading `.louperc.json`. |
| `--preset <name>` | `default` | Preset defaults: `default`, `responsive`, `app`, `landing`, or `strict`. |
| `--viewports <list>` | `desktop,mobile` | Comma-separated `WxH` sizes or preset tokens. |
| `--crawl` | on | Click safe tabs, switches, and disclosures to check state transitions. |
| `--no-crawl` | off | Inspect only the initial paint. Skip clicking controls. |
| `--max-states <n>` | `8` | Maximum interactive controls to click per viewport. |
| `--ready <js-expr>` | none | JavaScript expression to wait for before inspecting. |
| `--wait <ms>` | `0` | Extra settle delay after Smart Settle in milliseconds. |
| `--serve <cmd>` | none | Start a local server, wait until ready, probe it, and kill its process tree on exit. |
| `--serve-timeout <ms>` | `30000` | Startup timeout for `--serve` in milliseconds (minimum `1000`). |
| `--discover [N]` | off (`10`) | Discover up to `N` same-origin routes from `sitemap.xml` and framework files. |
| `--project-dir <dir>` | cwd | Project root that `--discover` scans for Next, Astro, and SvelteKit routes. |
| `--sweep [N]` | off (`6`) | Extract `@media` breakpoint edges from CSS and sweep up to `N` widths. |
| `--storage-state <path>` | none | Playwright `storageState` JSON file for authenticated pages. |
| `--header <Key: Value>` | none | Extra HTTP request header (repeatable). |

## Viewport presets

Touch emulation (`hasTouch`) turns on automatically for `tablet`, `tablet-landscape`, `mobile`, and `reflow`. `isMobile` stays `false` so Chromium does not hide horizontal overflow by auto-zooming.

| Token | Size | Touch |
| --- | --- | --- |
| `desktop-xl` | `1920x1080` | no |
| `desktop-lg` | `1440x900` | no |
| `desktop` | `1280x720` | no |
| `tablet-landscape` | `1024x768` | yes |
| `tablet` | `768x1024` | yes |
| `narrow` | `720x720` | no |
| `mobile` | `390x844` | yes |
| `reflow` (`reflow-320`) | `320x568` | yes |

## Screenshots, Proof Pack, and output

| Flag | Default | Description |
| --- | --- | --- |
| `--screenshots <dir>` | none | Output folder for annotated overview PNGs and `-crop.png` images. |
| `--out <dir>` | none | Routes to `--proof` when set, otherwise to `--screenshots`. |
| `--no-screenshots` | off | Skip writing failure screenshots. |
| `--proof [dir]` | off | Capture a HiDPI Proof Pack even when checks pass. Uses a temp folder if omitted. |
| `--themes <list>` | `light,dark` | Comma-separated themes for `--proof` (`light`, `dark`, or `light,dark`). |
| `--dpr <1-3>` | auto (`2` for proof) | Device pixel ratio for browser contexts. |
| `--before <path>` | none | Previous PNG or proof folder used to render `diff-pair.png` with pixel diff stats. |
| `--format <mode>` | `text` | Output format: `text`, `agent`, `json`, `github`, or `sarif`. |
| `--json` | off | Alias for `--format json`. |
| `--daemon` | off | Reuse the persistent warm Chromium daemon. |
| `-v`, `--version` | none | Print the package version. |
| `-h`, `--help` | none | Print usage help. |

A Proof Pack writes `desktop-light.png`, `desktop-dark.png`, `tablet-light.png`, `mobile-dark.png`, `mobile-full.png`, `crop-hero.png`, `crop-controls.png`, `states-strip.png`, `desktop-light-grid.png`, `proof-sheet.png`, `review.html`, and `manifest.json`. It also measures rendered `pixelContrast` samples.

## Check controls and baselines

| Flag | Default | Description |
| --- | --- | --- |
| `--strict-warnings` | off | Exit with code `1` on warnings as well as findings. |
| `--slop-copy` | off | Warn on generic AI slogans in headings and paragraphs (on in `landing`). |
| `--no-slop-copy` | off | Disable `slop-copy` warnings. |
| `--a11y` | off | Run optional `axe-core` audit (requires `axe-core` installed). |
| `--no-a11y` | off | Disable `axe-core` audit. |
| `--stress` | off | Expand visible UI text by `1.5x` to stress wrapping and overflow. |
| `--no-pixel-contrast` | off | Skip dual-capture pixel contrast over media, canvas, gradients, and blur. |
| `--vlm-handoff` | off | Attach a VLM craft-review packet when deterministic checks pass. |
| `--baseline <path>` | none | Compare against a saved JSON baseline and fail on new issues or bloat. |
| `--save-baseline <path>` | none | Save the current JSON result as a baseline file. |
| `--ignore-rule <list>` | none | Comma-separated rule IDs to ignore (repeatable). |
| `--ignore-url <list>` | none | Comma-separated URL substrings or `*` wildcards to ignore (repeatable). |

## Configuration file (`.louperc.json`)

`loupe` walks up from the current directory to locate `.louperc.json`. Precedence is CLI flags, then `.louperc.json`, then preset defaults.

```json
{
  "preset": "app",
  "targets": ["http://127.0.0.1:5173", "http://127.0.0.1:5173/settings"],
  "ignore": {
    "rules": ["orphan-wrap"],
    "urls": ["analytics.example.com/*"]
  }
}
```

## Storybook audit

Run `loupe storybook` against a live Storybook URL or a static `storybook-static` directory.

```sh
loupe storybook ./storybook-static --filter button --limit 10 --format agent
```

## Taste Bank and variant review

Store visual win/lose anchors and generate standalone HTML review pages with zero external dependencies. Set `LOUPE_TASTE_BANK` or pass `--bank <dir>` to override `~/.loupe/taste-bank`.

```sh
loupe taste init
loupe taste add --win after.png --lose before.png --archetype landing --scope my-app --note "Clearer focal contrast"
loupe taste query --archetype landing --scope my-app --limit 3
loupe taste list
loupe taste review --variants v1.png,v2.png --labels Quiet,Editorial --out review.html
```

Records store relative POSIX image paths inside `bank.jsonl` so the directory syncs across Windows and macOS.

## Warm browser daemon

Start the daemon to skip Chromium cold launches across repeated local runs.

```sh
loupe daemon start
loupe daemon status
loupe daemon stop
```

## MCP server (`loupe-mcp`)

Run `loupe mcp` over stdio for MCP clients without shell access. Its eight tools are `probe_ui`, `diff_ui_baseline`, `discover_routes`, `vlm_handoff`, `taste_bank`, `loupe_daemon`, `loupe_miss` and `loupe_rules`.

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

Tool calls default to `--format agent` and reuse the warm daemon. When shell access is available, calling the CLI directly keeps MCP schemas out of prompt context.
