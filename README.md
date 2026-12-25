# loupe

`loupe` checks rendered web pages for layout bugs, broken media, unlabeled controls, runtime errors, and dead interactions. It uses no project-specific selectors. AI coding agents and developers can run it after UI edits on desktop and mobile viewports.

## Install

Requires Node 20 or later. Works with `npm`, `pnpm`, or `npx`.

```bash
npx -y @codepawlhq/loupe http://127.0.0.1:5173 --format agent
```

## For AI Coding Agents

Give your agent this repo link or install the bundled skill (`skills/loupe/SKILL.md`):

```bash
npx skills add codepawl/loupe
```

When shell access is available, calling `npx -y @codepawlhq/loupe <url-or-file> --format agent` directly avoids keeping MCP tool schemas in context every turn. For clients without shell access, use the optional MCP server below.

From a local clone:

```bash
npm install
# or: pnpm install
```

`loupe` uses Playwright (`playwright-core`). It tries `LOUPE_CHROME_PATH`, bundled Chromium (when installed), Google Chrome, Microsoft Edge, and common system Chromium paths on Linux and macOS. If no browser is found, run:

```bash
npx playwright-core install chromium
```

## CLI usage

Check a running URL (positional or `--url`):

```bash
loupe http://127.0.0.1:5173
node bin/loupe.mjs --url http://127.0.0.1:5173
```

Check a local HTML file (positional or `--file`):

```bash
loupe path/to/index.html
node bin/loupe.mjs --file path/to/index.html
```

Check multiple URLs or files in one run (shares one browser instance):

```bash
loupe http://127.0.0.1:5173 http://127.0.0.1:5173/settings
```

Options:

- `--url <url>`: Target HTTP(S) URL to probe (repeatable).
- `--file <html-path>`: Local HTML file to serve and probe (repeatable).
- `--config <path>`: Explicit path to `.louperc.json`.
- `--no-config`: Skip loading `.louperc.json`.
- `--preset <name>`: Preset defaults (`default`, `responsive`, `app`, `landing`, `strict`). `--preset responsive` covers `desktop-lg` (`1440x900`), `desktop-xl` (`1920x1080`), `tablet` (`768x1024`, touch), `mobile` (`390x844`, touch), and `reflow` (`320x568`, touch).
- `--viewports <list>`: Comma-separated `WxH` sizes or presets (`desktop-xl`, `desktop-lg`, `desktop`, `tablet`, `tablet-landscape`, `narrow`, `mobile`, `reflow`/`reflow-320`). Defaults to `1280x720,390x844`. Touch emulation (`hasTouch`, triggering `@media (pointer: coarse)` and `(hover: none)` without Chromium `isMobile` overflow auto-zoom) turns on automatically for tablet, mobile, and reflow viewports.
- `--crawl`: Enable interactive crawl (default: enabled).
- `--no-crawl`: Inspect only the initial paint. Skip clicking safe tabs, switches, and disclosures.
- `--max-states <n>`: Maximum interactive controls to click per viewport. Defaults to `8`.
- `--ready <js-expr>`: JavaScript expression to wait for before inspecting.
- `--wait <ms>`: Extra settle delay after Smart Settle in milliseconds. Defaults to `0`.
- `--screenshots <dir>`: Output folder for numbered overview PNGs plus localized `-crop.png` images.
- `--out <dir>`: Output folder (routes to `--proof` when `--proof` is set, otherwise `--screenshots`).
- `--no-screenshots`: Skip writing failure screenshots.
- `--proof [dir]`: Capture a clean HiDPI Proof Pack in parallel (`desktop-light.png`, `desktop-dark.png`, `tablet-light.png`, `mobile-dark.png`, `mobile-full.png`, `crop-hero.png`, `crop-controls.png`, `states-strip.png`, `desktop-light-grid.png`, `proof-sheet.png`, `review.html`, and `manifest.json`) even when deterministic checks pass. Omits `[dir]` to write to a temp directory automatically. Measures real rendered `pixelContrast` samples (surfaces failing AA thresholds print a CLI warning) and writes `pixelDiff` when `--before` is set.
- `--themes <list>`: Comma-separated themes for `--proof` (`light`, `dark`, or `light,dark`). Defaults to `light,dark`.
- `--dpr <1-3>`: Device pixel ratio for browser contexts (`--proof` defaults to `2`).
- `--before <path>`: Previous screenshot PNG or proof folder to stitch a 3-panel `diff-pair.png` (`BEFORE | AFTER | DIFF (x% changed)`) with quantitative `pixelDiff` stats.
- `--strict-warnings`: Return exit code `1` on warnings as well as findings.
- `--slop-copy`: Warn on generic AI marketing clichés in visible headings and paragraphs (auto-enabled in `--preset landing`).
- `--no-slop-copy`: Disable `slop-copy` warnings (overrides `--preset landing`).
- `--a11y`: Run opt-in `axe-core` accessibility audit (lazy-loaded, requires optional `axe-core` package). Critical/serious violations fail as `a11y` findings; moderate/minor log as warnings. Filter with `--ignore-rule a11y` or `--ignore-rule a11y:<rule-id>`.
- `--no-a11y`: Disable `axe-core` audit (overrides `.louperc.json`).
- `--stress`: Expand visible UI text by `1.5x` using each node's own words to stress wrapping and overflow.
- `--baseline <path>`: Compare against a saved loupe JSON baseline and fail on new findings or bloat (`chromeHeightPx`, `buttonCount`, `pillCount`).
- `--save-baseline <path>`: Save the current JSON result as a baseline file.
- `--storage-state <path>`: Playwright `storageState` JSON (cookies/localStorage) for authenticated pages.
- `--header <Key: Value>`: Extra HTTP request header (repeatable).
- `--sweep [N]`: Extract `@media` breakpoint edges from CSS and sweep up to `N` critical widths (default `6`).
- `--serve <cmd>`: Start a local dev server command, wait for readiness, probe it, and terminate the full process tree cleanly on exit.
- `--serve-timeout <ms>`: Startup timeout for `--serve`. Defaults to `30000`.
- `--discover [N]`: Auto-discover up to `N` same-origin routes from `sitemap.xml`, crawled links, and static framework route files (Next App/Pages, Astro, SvelteKit). Defaults to `10`.
- `--project-dir <dir>`: Project root used by `--discover` for static framework route scanning.
- `--no-pixel-contrast`: Disable default-pass dual-capture pixel contrast for text over images, videos, canvases, gradients, or `backdrop-filter`.
- `--vlm-handoff`: Attach a calibrated VLM craft-review escalation packet (gated strictly on deterministic PASS).
- `--ignore-rule <list>`: Comma-separated rule IDs to ignore (repeatable).
- `--ignore-url <list>`: Comma-separated URL substrings or `*` wildcards to ignore for runtime errors (repeatable).
- `--format <mode>`: Output format (`text`, `agent`, `json`, `github`, `sarif`). `--format agent` keeps CSS selectors, winning CSS rule blame (`css:`), 1-line fix hints, crop + overview paths, and collapses clean viewports. `--format github` emits PR annotations; `--format sarif` emits SARIF 2.1.0 for GitHub Code Scanning.
- `--daemon`: Reuse a persistent warm browser daemon (`loupe daemon start|status|stop`).
- `--json`: Alias for `--format json`.
- `-v, --version`: Print the package version.
- `-h, --help`: Show usage help.

### Configuration (`.louperc.json`)

`loupe` walks up from the current directory to find `.louperc.json`. Precedence is: explicit CLI flags > `.louperc.json` > preset > defaults.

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

Both `--flag value` and `--flag=value` forms are supported. Exit codes: `0` when checks pass, `1` when findings fail, and `2` on invalid input or launch errors.

## Programmatic usage

```js
import { formatSummary, runProbe } from "@codepawlhq/loupe";

const result = await runProbe({ url: "http://127.0.0.1:5173" });
console.log(formatSummary(result));
```

- `loupe` also checks desktop/app layout regressions by default: `popover-covers-trigger`, `trigger-position-jump`, `empty-layout-pane`, `main-content-collapsed`, `vertical-align-drift`, `column-action-misaligned`, `hover-geometry-shift`, and `prose-block-cramped`.

Playwright Test integration:

```js
import { test as base } from "@playwright/test";
import { withLoupe } from "@codepawlhq/loupe/playwright";

const test = withLoupe(base);

test("home renders cleanly", async ({ page, loupe }) => {
  await page.goto("http://127.0.0.1:5173");
  await loupe.assertClean();
});
```

Storybook audit:

```bash
loupe storybook ./storybook-static --filter button --limit 10 --format agent
```

You can also probe multiple targets on one shared browser instance with `runProbeBatch([{ url }, { file }], options)`, or pass an existing Playwright `browser` instance via `runProbe({ url, browser })`. TypeScript declarations are bundled in `src/index.d.ts`.

## Taste Bank & Variant Review

Store visual win/lose anchors and build standalone full-size instant-flip variant review HTML pages with zero external dependencies:

```bash
loupe taste init
loupe taste add --win after.png --lose before.png --archetype landing --scope my-app --note "Stronger focal contrast"
loupe taste query --archetype landing --scope my-app --limit 3
loupe taste list
loupe taste review --variants v1.png,v2.png --labels Quiet,Editorial --out review.html
```

Set `LOUPE_TASTE_BANK` (or pass `--bank <dir>`) to override the default `~/.loupe/taste-bank` path. Records store relative POSIX image paths inside `bank.jsonl` so the folder syncs cleanly across Windows and macOS.

## MCP Server (`loupe-mcp`)

Run `loupe mcp` (or the `loupe-mcp` binary) over stdio to expose `probe_ui` (with `proofDir`, `themes`, `dpr`, `beforePath`), `diff_ui_baseline`, `taste_bank`, and `loupe_daemon` to MCP-compatible coding agents. Tool calls default to `--format agent` and reuse the warm browser daemon.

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

When running against a local dev server (React, Vue, Svelte, or Astro), `loupe` also extracts normalized `file:line` component locations (for example `src/components/Topbar.tsx:42`) alongside CSS selectors when findings occur.

## Checks

Findings fail the run:

- `horizontal-overflow`: Document scroll width exceeds the viewport width.
- `backdrop-gap`: A wide decorative backdrop or `object-fit: contain` media stops short of the viewport edges, leaving unintended blank side bands on wide screens.
- `cramped-spacing`: Text or controls sit too tightly against borders inside bordered/surface cards, styled pills, or squeezed heading rows.
- `overlap`: Two visible interactive controls in the same layer overlap at their shared center.
- `surface-overlap`: An interactive control overlaps chrome such as a header, nav bar, or sticky surface (top header straddle checks run at `scrollY <= 2`).
- `text-occluded`: A fixed top bar covers a heading or paragraph at the top of the page (`scrollY <= 2`).
- `text-collision`: Two non-overlapping text nodes visibly collide in the same layer.
- `bad-control-wrap`: A compact header, nav, toolbar, or tab control wraps onto 2 or more lines.
- `contrast-check`: Critically low text contrast (`< 2.5:1` normal, `< 2.0:1` large) against the composited background.
- `chrome-budget`: Persistent fixed or sticky bars cover too much viewport height (`>= 25%` mobile, `>= 30%` desktop).
- `placeholder-copy`: Visible text outside code blocks contains broken render tokens such as `[object Object]`, `Invalid Date`, `Lorem ipsum`, or `$NaN`.
- `distorted-image`: A visible raster `<img>` is stretched by `1.35x` or more via `object-fit: fill`.
- `grid-blowout`: A static or relative child overflows an `overflow-x: visible` grid or bordered container without a clipping/scrolling ancestor.
- `unlabeled-input`: A visible form control (`input`, `select`, `textarea`) has no label, `aria-label`, `title`, or `placeholder`.
- `viewport-clip`: An interactive control extends outside the viewport bounds.
- `broken-image`: A visible `<img>` finished loading with `naturalWidth === 0`.
- `unlabeled-control`: A button has no text, `aria-label`, `title`, or `aria-labelledby`.
- `sibling-size-mismatch`: Same-row icon-only buttons inside a toolbar, header, nav, or flex row differ in width or height by `3px` or more.
- `asymmetric-sibling-alignment`: Full-width peer controls inside a sidebar `aside` drift by `2px` to `8px` in width.
- `disclosure-sibling-shift`: Opening a disclosure shifts another control in the same horizontal row vertically by more than 8px.
- `orphan-wrap`: A wrapping flex row of 3 to 12 controls drops 1 lone orphan item onto the last line.
- `nested-scroll`: A floating overlay contains both an outer and inner vertically scrollable element.
- `all-disabled-menu`: A visible floating menu has 2 or more items and every item is disabled.
- `undismissible-popover`: Opening a popover or dialog during crawl fails to close on outside click or `Escape`.
- `focus-trap`: Pressing `Tab` inside an open modal (`aria-modal="true"` or dialog with backdrop) escapes focus to the background page.
- `focus-obscured`: Tabbed focus lands completely behind fixed or sticky chrome (WCAG 2.2 SC 2.4.11).
- `broken-anchor-link`: A visible in-page `href="#id"` link points to a missing target element.
- `click-intercepted`: An enabled visible control has `pointer-events: none` or is completely covered by another element.
- `hydration-mismatch`: Console or runtime errors report React/Next/Vue/Nuxt/Svelte/Angular SSR hydration mismatches.
- `failed-stylesheet`: An active stylesheet failed to load (`requestfailed`, HTTP >= 400, or `link.sheet === null`).
- `webfont-failure`: A webfont failed to load (HTTP >= 400, network failure, or `FontFace.status === "error"`).
- `layout-shift`: Session-window Cumulative Layout Shift (CLS) reached `>= 0.25` (poor).
- `dark-mode-native-control-mismatch`: A dark page lacks effective `color-scheme: dark`, leaving native controls light.
- `baseline-bloat`: Persistent chrome height, button count, or badge pill count grew past threshold relative to `--baseline`.
- Runtime errors: `pageerror`, `console.error`, and HTTP responses with status `400` or higher (except `/favicon.ico`).

Warnings are reported without failing unless `--strict-warnings` is set:

- `sibling-size-mismatch`: Same-row peer text buttons in the same visual tier differ in height by `3px` or more.
- `asymmetric-sibling-alignment`: Full-width peer controls in a column container drift by `2px` to `8px` in left, right, or width.
- `contrast-check`: Text contrast falls below WCAG AA (`4.5:1` normal, `3.0:1` large) without reaching the critical threshold.
- `chrome-budget`: Multiple persistent bars cover `20%` (mobile) or `23%` (desktop) or more of the viewport height.
- `badge-pill-sprawl`: A single container holds `5` or more compact pill badges.
- `action-overload`: A toolbar exposes `8` or more peer action buttons or `2` or more competing primary CTAs.
- `unlabeled-input`: A form control relies solely on `placeholder` text without a real label.
- `crowded-targets`: Small interactive targets (`< 24x24px`) sit closer than `24px` center-to-center (WCAG 2.2 SC 2.5.8).
- `nested-card-depth`: Bordered or elevated cards nest `3` or more levels deep.
- `weak-hierarchy`: Flat/inverted `h1` size, micro text under `10px`, overly wide prose measure (`> 65x` font size), or crushed narrow text columns.
- `missing-alt-text`: A visible loaded `<img>` has no `alt` attribute (use `alt=""` for decorative images).
- `focus-visible`: Tabbing to a focusable control shows no outline and no visual style change across the control, its pseudos, parent, or first child.
- `silent-truncation`: Text overflows a clipped box with no `title` tooltip.
- `tiny-target`: An interactive control is smaller than `20x20px` (standard inline text links are exempt).
- `duplicate-control`: Simultaneous visible search inputs, redundant back controls when the top bar has one, or duplicate sibling button labels.
- `slop-copy`: Opt-in (`--slop-copy`, auto-enabled in `--preset landing`) warning when visible headings or paragraphs use generic AI marketing clichés.
- `apca-contrast`: APCA (`0.0.98G-4g`) perceptual contrast warning on dark-mode reverse-polarity body text or thin typography (`font-weight <= 300`).
- `layout-shift`: Session-window CLS in the `0.10 to 0.24` (needs improvement) range.
- `dark-mode-native-control-mismatch`: Scrollable dark page without `color-scheme: dark` or custom scrollbar styling.
- Dead controls: Safe clicked controls produce no DOM, URL, state, or error change.

Add `data-loupe-ignore="rule-name"` (comma-separated rule IDs or `"*"`) on an element to suppress intentional exceptions inline. When a finding has a CSS root cause, `loupe` lazily queries CDP `CSS.getMatchedStylesForNode` (zero cost on clean pages) and prints the winning rule and line number (`css: styles.css:42 .card { padding: 4px }`).

When a dialog is open (`dialog[open]`, `[role="dialog"]`, `[role="alertdialog"]`, or `[aria-modal="true"]`), checks scope inside that dialog and ignore full-screen backdrops. Failure screenshots capture the page before dismissing open or stuck overlays.

## Tests & Benchmark

```bash
pnpm run typecheck
pnpm test
pnpm run bench
```

`src/inspect.mjs` composes modular browser detectors from `src/detectors/{context,layout,visual,spacing}.mjs` into a single CSP-safe function (no in-page `eval`). `test/types.test-d.ts` checks public TypeScript declarations with `tsc --noEmit`. `test/cli.test.mjs` covers argument parsing, `.louperc.json` validation, presets, ignore filters, and summary formatting. `test/probe.test.mjs` runs real headless browser checks across layout, overlay dismissal, state diffing, optional `--a11y`, and peer control sizing rules. `bench/run-bench.mjs` runs the `loupe-bench` quality gate across 30 clean and 30 broken fixtures (fails when Precision `< 95%` or Recall `< 100%`).

<!-- CODEPAWL-SPONSORS:START -->
## Sponsors

CodePawl open-source tools and datasets stay free under permissive licenses. Sponsors fund GPU compute, hardware testing, and engineering time across GitHub, Hugging Face, and web.

<p align="center">
  <a href="https://codepawl.com/sponsorship-deck.pdf">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/codepawl/.github/main/sponsors/ecosystem-sponsors-dark.svg">
      <img alt="CodePawl Ecosystem Sponsors" src="https://raw.githubusercontent.com/codepawl/.github/main/sponsors/ecosystem-sponsors.svg" width="840">
    </picture>
  </a>
</p>

Company sponsorships start at $100/month across all active CodePawl repos and 30 Hugging Face datasets. [View the sponsorship deck (PDF)](https://codepawl.com/sponsorship-deck.pdf) or [sponsor on GitHub](https://github.com/sponsors/codepawl).
<!-- CODEPAWL-SPONSORS:END -->

## License

MIT
