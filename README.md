<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/loupe-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="assets/loupe-logo-light.png">
    <img alt="loupe" src="assets/loupe-logo-light.png" height="60">
  </picture>
</h1>

<h3 align="center">Zero-selector UI and layout probe for rendered web apps and AI agents, running on Node 20 and Chromium.</h3>

<p align="center">
  <a href="#install">Install</a> |
  <a href="#quickstart">Quickstart</a> |
  <a href="#benchmarks">Benchmarks</a> |
  <a href="docs/CLI.md">Docs</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/loupe-preview-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="assets/loupe-preview-light.png">
    <img alt="loupe annotated overview and --format agent output flagging overlap, empty pane, low contrast, and cramped spacing" src="assets/loupe-preview-light.png" width="880">
  </picture>
</p>

`loupe` audits rendered pages for layout overlaps, broken media, low contrast, empty panes, focus traps, and dead controls. It needs no project selectors or test scripts.

## Install

Requires Node 20 or later. `loupe` uses `playwright-core` and detects `LOUPE_CHROME_PATH`, bundled Chromium, Google Chrome, or Microsoft Edge automatically.

```sh
npx -y @codepawlhq/loupe http://127.0.0.1:5173 --format agent
```

Install the bundled agent skill (`skills/loupe/SKILL.md`):

```sh
npx skills add codepawl/loupe
```

| Channel | Command or link | Notes |
| --- | --- | --- |
| npm package | `npm install -D @codepawlhq/loupe` | Includes `loupe` and `loupe-mcp` binaries plus `.d.ts` types |
| Playwright fixture | `@codepawlhq/loupe/playwright` | Exports `auditPage` and `withLoupe` |
| Bundled Chromium | `npx playwright-core install chromium` | Needed only if no local browser exists |

## Quickstart

1. Probe a running URL or local HTML file with compact agent output.

   ```sh
   npx -y @codepawlhq/loupe http://127.0.0.1:5173 --format agent
   ```

   It prints `loupe PASS` or `loupe FAIL` with selectors, winning `css:` rules, and `fix:` hints.

2. Audit all 5 responsive viewports and `@media` breakpoint edges.

   ```sh
   npx -y @codepawlhq/loupe http://127.0.0.1:5173 --preset responsive --sweep
   ```

   It tests `1440x900`, `1920x1080`, `768x1024`, `390x844`, `320x568`, and extracted CSS breakpoint widths.

3. Capture a clean HiDPI Proof Pack for visual review.

   ```sh
   npx -y @codepawlhq/loupe http://127.0.0.1:5173 --proof ./proof
   ```

   It writes light/dark desktop, tablet, and mobile PNGs, `proof-sheet.png`, `review.html`, and `manifest.json`.

4. Start your dev server, discover routes, and fail CI on regressions.

   ```sh
   npx -y @codepawlhq/loupe --serve "npm run dev" --discover 10 --format sarif
   ```

   It waits for readiness, checks up to `10` discovered routes, and stops the server tree cleanly.

See [docs/CLI.md](docs/CLI.md) for `.louperc.json`, `--storage-state`, `--baseline`, Storybook audits, Taste Bank, and `loupe mcp`.

## API

```js
import { formatAgentSummary, runProbe } from "@codepawlhq/loupe";

const result = await runProbe({ url: "http://127.0.0.1:5173" });
console.log(formatAgentSummary(result));
```

Use `withLoupe` from `@codepawlhq/loupe/playwright` inside Playwright Test to call `await loupe.assertClean()`.

## Benchmarks

Measured on release `v0.4.0` (`1703885`). Full tables, live site audits, and reproduction steps live in [BENCHMARKS.md](BENCHMARKS.md).

| Suite | Result | Latency |
| --- | --- | --- |
| `loupe-bench` (`41` clean + `48` broken) | `100.0%` precision (`0.0%` FP), `67 / 67` (`100.0%`) recall, `0` clean warnings | `p50 248ms`, `p95 483ms` |
| Live CodePawl sites (`3` targets, `5` viewports each) | `PASS` (`0` findings, `0` warnings) | `16.8s` total |

## Features

### Layout, visual, and spacing checks

- Detects overlaps, `surface-overlap`, `text-occluded`, `text-collision`, `viewport-clip`, `horizontal-overflow`, and `grid-blowout`.
- Catches `backdrop-gap`, `cramped-spacing`, `prose-block-cramped`, `empty-layout-pane`, `main-content-collapsed`, `vertical-align-drift`, and `column-action-misaligned`.
- Runs WCAG `contrast-check`, APCA checks, and dual-capture `pixel-contrast` over images, gradients, video, canvas, and blur.
- Checks `transformed-fixed-trap`, `stacking-context-clip`, `unsized-media`, `distorted-image`, `broken-image`, `webfont-failure`, and `dark-mode-native-control-mismatch`.

### Interactions, CDP audits, and AI loops

- Crawls safe controls to detect `dead-control`, `undismissible-popover`, `popover-covers-trigger`, `trigger-position-jump`, `disclosure-sibling-shift`, and `hover-geometry-shift`.
- Audits `focus-trap`, `focus-obscured`, `focus-visible`, `click-intercepted`, `broken-anchor-link`, and optional `axe-core` (`--a11y`).
- Reports CDP `quirks-mode`, `mixed-content`, `csp-violation`, `cors-error`, `webfont-fallback`, `hydration-mismatch`, and `layout-shift`.
- Emits lazy CDP CSS rule blame, component `file:line` traces, `-crop.png` defect crops, and optional `--vlm-handoff` packets.

### Workflows and integrations

- Ships `text`, `agent`, `json`, `github`, and `sarif` output formats plus `--baseline` bloat diffs.
- Includes `--serve`, `--discover`, `--sweep`, `loupe storybook`, `--stress`, and authenticated `--storage-state` audits.
- Provides a persistent `loupe daemon`, offline `loupe taste` win/lose bank, and 6-tool `loupe mcp` stdio server.

## Platforms and build from source

| Platform | Verified scope |
| --- | --- |
| Windows 11 x64 | Node `20+`, `89 / 89` tests, `tsc --noEmit` clean |
| macOS | Node `20+`, `89 / 89` tests, `tsc --noEmit` clean |
| Linux x64 (CI) | Node `20+`, GitHub Actions CI and npm trusted publish |

Run these commands from a local clone to verify types, tests, and benchmarks:

```sh
pnpm install
pnpm run typecheck
pnpm test
pnpm run bench
```

See [docs/CHECKS.md](docs/CHECKS.md) for the complete rule list and `data-loupe-ignore` inline suppression.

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
