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

`loupe` finds UI bugs in a real browser and points your coding agent to the affected elements. A full scan needs no project selectors or test scripts.

[Version 0.7.0](CHANGELOG.md) warns when an invisible layer intercepts a click or a button claims to expand a panel that stays hidden. It also checks icons, form fields and sticky bars. See [state checks](docs/CHECKS.md#state-checks) and [optional probes](docs/CLI.md#optional-probes).

Loupe can test a CSS fix for a blocked button and undo it. The [experimental Playwright API](#incremental-css-audits-experimental) can recheck individual rows after an agent edits CSS.

## Install

Requires Node 20 or later. `loupe` uses `playwright-core` and detects `LOUPE_CHROME_PATH`, bundled Chromium, Google Chrome, or Microsoft Edge automatically.

```sh
npx -y @codepawlhq/loupe http://127.0.0.1:5173 --format agent
```

Install the optional [agent skill](skills/loupe/SKILL.md) from GitHub.

```sh
npx skills add codepawl/loupe
```

| Channel | Command or link | Notes |
| --- | --- | --- |
| npm package | `npm install -D @codepawlhq/loupe` | Includes `loupe` and `loupe-mcp` binaries plus `.d.ts` types |
| Playwright fixture | `@codepawlhq/loupe/playwright` | Exports `auditPage`, `createIncrementalAudit` and `withLoupe` |
| Bundled Chromium | `npx playwright-core install chromium` | Needed only if no local browser exists |

## Quickstart

1. Probe a running URL or local HTML file with compact agent output.

   ```sh
   npx -y @codepawlhq/loupe http://127.0.0.1:5173 --format agent
   ```

   It prints `loupe PASS` or `loupe FAIL` with selectors, winning `css:` rules, and `fix:` hints.

   When an invisible layer blocks a button, loupe can [try a CSS rule](docs/CHECKS.md#blocked-buttons) in the browser. It tests five points on the button, removes the rule and checks those points again. The report includes the rule and hit counts. Project files stay untouched.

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

## When a scan passes but you can see a bug

Capture the broken state with `loupe miss start`, fix the CSS, then run `loupe miss finish` on the same screen. loupe can check for clipped dialog actions, hard-to-read placeholders and text squeezed beside controls. Each verified check starts as a project warning.

[Capture a missed defect](docs/CLI.md#capture-a-missed-defect) explains how to verify a fix, review evidence and turn off local history.

## API

```js
import { formatAgentSummary, runProbe } from "@codepawlhq/loupe";

const result = await runProbe({ url: "http://127.0.0.1:5173" });
console.log(formatAgentSummary(result));
```

Use `withLoupe` from `@codepawlhq/loupe/playwright` inside Playwright Test to call `await loupe.assertClean()`.

### Incremental CSS audits (experimental)

Keep a session open while editing a list of independent sibling rows. The rows can sit directly under `body` or inside plain `main`, `article`, `div`, `section`, `ul` and `ol` wrappers. For a React root, use a selector such as `#root > article`. This example assumes an open Playwright page with a price inside an article.

```js
import { createIncrementalAudit } from "@codepawlhq/loupe/playwright";

const session = createIncrementalAudit(page, "body > article", {
    projectDir: process.cwd(),
});
try {
    const baseline = await session.scan();
    await page.locator("#price").evaluate(node => {
        node.style.color = "#aaa";
    });
    const report = await session.scan();
    console.log(baseline.mode, report.mode, report.reason, report.findings, report.warnings);
} finally {
    await session.dispose();
}
```

Pass `projectDir` to load the same local checks as `auditPage(page, { projectDir })`. Each scan reads the current rule status and rechecks visible controls for clipped actions, squeezed text and low-contrast placeholders. Add `noReceipt: true` to leave history and promotion counters unchanged.

The first scan runs a full audit. For independent lists, loupe also compares the smaller scan with that baseline. Later scans revisit edited rows, their neighbors, the list boundaries and the surrounding UI. The session reuses the baseline focus and pixel checks. It can also reuse a successful overlay test after checking the current hit stack.

The session can recheck text and class changes, children inside a row and rows added or removed at the end. It samples the current frame of local animations. A fixed modal mounted directly under `body` can temporarily replace the list as the inspection scope. Start the session before opening the modal.

Check `report.mode` and `report.reason` after each scan. Reordering rows, resizing the list globally, moving the viewport, large animation groups and unsupported styles can trigger a full audit. Always verify the final state with `auditPage(page)`. To compare animation frames, pause playback at the same time for both scans.

When a text editor has focus, Playwright audits defer automatic Tab checks to avoid committing edits on blur. The report includes `focusDeferred: true`. Finish editing and rescan, or set `checkFocus: true` to request native keyboard checks during a full audit.

On pages with up to 2,500 body descendants, focus an editor before the first scan. Pass a selector for the field or list. Check `report.path` to see which work loupe repeated.

| Path | What loupe checked |
| --- | --- |
| `fields` | Remeasured form text and checked local rules using the previous layout. |
| `prepared` | Validated a layout prepared between edits and checked the current project rules. |
| `pixels` | Ran DOM detectors again and reused measured background colors or unchanged contrast results. |
| `edge` | Checked a narrow strip at the top of the viewport against previously measured blank rows below the text. |
| `refresh` | Needed a fresh layout or new contrast screenshots. Check `reason` for the cause. |

In the development version, editor sessions can prepare layout checks between edits on pages with 150 to 2,500 body descendants. Preparation starts after a short pause if the browser has idle time. A new mutation cancels unfinished work. Calling `scan()` immediately still works.

`report.preparationMs` measures background work since the previous scan, including mutation tracking during preparation and discarded work. Add it to the elapsed time of `scan()` to estimate total processing time. Pass `prepareOnIdle: false` to `createIncrementalAudit` to run checks only on demand.

Larger pages use the independent list checks. These track field values even when a script changes them without firing an input event. After editing ends, keyboard checks resume.

Changing a row class can hide a focus ring without moving a button. When styles can change that ring, loupe repeats the native Tab check. It samples up to six controls by default.

Editor sessions recheck layout when a tracked media query changes or a popover opens. Pages with a canvas also need fresh checks because drawing can change pixels without changing the DOM.

On smaller pages, loupe can recheck contrast after a vertical scroll from the background samples it already measured. Newly visible text, thin fragments and changed layers can require fresh screenshots.

### Checking dashboard designs in Playwright

The development version warns when two or more labels in the last row cross a rounded card's bottom border (`card-label-overflow`). One floating badge does not trigger this check.

To infer styles from the current page, run `loupe --file index.html --infer-design --json`. You can also set `inferDesign: true` in the project config, MCP probe arguments, `auditPage` or `createIncrementalAudit`.

loupe compares at least four visible peers with matching markup and classes, including labels in the same position inside repeated rows. At least 75% must agree. It skips selected controls and active animations. A single heading or a uniformly awkward design has no local counterexample.

| Computed CSS | Minimum difference |
| --- | --- |
| Padding, flex or grid gap, line height | 4 px |
| Font size | 2 px |
| Font weight | 200 |
| Uniform corner radius on a painted surface | 3 px |

Each `design-outlier` warning includes the selector, measured and expected values, unit and vote counts in `design`. Read `designProfiles` on the Playwright report or a CLI viewport's `base` to inspect the supporting examples. These are suggestions. Review intentional exceptions before applying CSS. Inference is off by default and runs across the document on every enabled scan, including incremental scans.

In navigation, sidebars and lists, `connector-icon-overlap` flags a mostly vertical SVG connector crossing a separate icon. loupe samples the painted shapes in screen coordinates. Overlapping SVG bounds alone do not trigger a finding. This check covers positioned SVG overlays and icons 10 to 48 CSS pixels wide and tall. It skips masked and clip-path content.

Use `previewRepairs` on a stable Playwright page to try inline styles. It enables design inference by default and can adjust inferred values, grow aligned cards together or shorten a simple vertical SVG path before its first bend. Ordinary audits leave these styles alone.

```js
import { previewRepairs } from "@codepawlhq/loupe/playwright";

const preview = await previewRepairs(page, { strictWarnings: true });
try {
    console.log(preview.edits, preview.verified, preview.after.passed);
    if (preview.verified) await page.screenshot({ path: "preview.png" });
} finally {
    await preview.undo();
}
```

loupe runs a second audit and rolls back if a targeted issue remains or a new issue appears. `verified` means the edits passed that check. Other issues can remain, so inspect `after` before accepting a change. The preview only changes the open page. Review the result before editing source files.

To check a project's CSS values, pass `designChecks` to `auditPage` or `createIncrementalAudit`.

```js
await auditPage(page, {
    designChecks: [
        { selector: ".sidebar a", property: "column-gap", px: 10 },
        { selector: ".balance", property: "font-size", px: 42 }
    ]
})
```

Each visible mismatch produces a `design-value` warning. A selector with no matches throws an error. Use physical padding sides, row or column gap, top-left border radius or font size. loupe compares computed CSS values in pixels. A percentage or a keyword such as `normal` counts as a mismatch. Omit these checks to leave those design decisions to the project.

[Run the comparison against full audits](bench/rust/README.md#check-incremental-css-edits).

## Benchmarks

Version 0.7.0 detected all 177 expected issues across 157 broken cases on Windows and macOS. All 152 clean cases passed. One form produced three mobile font warnings.

On a nested React list with 10,000 elements, incremental scans took **11.67 ms** at the median versus **368.14 ms** for full scans. All 48 reports matched. The Windows timings include browser communication and DOM reads after setup.

Across four live React apps, 36 of 50 actions used incremental scans. Their median was **18.97 ms**. Including 14 full rescans brought the median to **31.99 ms**. [Benchmark results, reproduction steps and limits](BENCHMARKS.md)

## Features

### Layout, visual, and spacing checks

- Detects overlaps, `surface-overlap`, `text-occluded`, `text-collision`, `viewport-clip`, `horizontal-overflow`, and `grid-blowout`.
- Catches `backdrop-gap`, `cramped-spacing`, `prose-block-cramped`, `gestalt-proximity-violation`, `non-concentric-radius`, `empty-layout-pane`, and `vertical-align-drift`.
- Runs WCAG `contrast-check`, APCA checks, and dual-capture `pixel-contrast` over images, gradients, video, canvas, and blur.
- Checks `transformed-fixed-trap`, `stacking-context-clip`, `unsized-media`, `distorted-image`, `broken-image`, `webfont-failure`, and `dark-mode-native-control-mismatch`.

### Interactions, CDP audits, and AI loops

- Detects nested dialogs, narrow row targets, repeated status badges and decorative borders.
- Flags empty states that flash during loading and skeletons that change shape before content appears.

- Crawls safe controls for `dead-control`, `popover-covers-trigger`, `trigger-position-jump`, `hover-geometry-shift`, and `orphan-radio-input`.
- Audits `focus-trap`, `focus-obscured`, `click-intercepted`, `click-center-blocked`, `expanded-panel-hidden`, `destructive-cta-adjacent`, `double-leading-icon`, and optional `axe-core` (`--a11y`).
- Reports CDP `quirks-mode`, `mixed-content`, `csp-violation`, `cors-error`, `webfont-fallback`, `hydration-mismatch`, and `layout-shift`.
- Emits CDP CSS blame, `file:line` traces, `-crop.png` crops, run receipts, and `craft` or `walkthrough` handoff packets.

### Workflows and integrations

- Ships `text`, `agent`, `json`, `github`, and `sarif` output formats plus `--baseline` bloat diffs.
- Includes `--serve`, `--discover`, `--sweep`, `loupe storybook`, `--stress`, and authenticated `--storage-state` audits.
- Provides a persistent `loupe daemon`, offline `loupe taste` win/lose bank, and 6-tool `loupe mcp` stdio server.

## Platforms and build from source

| Platform | Verified scope |
| --- | --- |
| Windows 11 x64 | Node `20+`, `96 / 96` tests, `tsc --noEmit` clean |
| macOS | Node `20+`, `96 / 96` tests, `tsc --noEmit` clean |
| Linux x64 (CI) | Node `20+`, GitHub Actions CI and npm trusted publish |

Run these commands from a local clone to verify types, tests, and benchmarks:

```sh
pnpm install
pnpm run typecheck
pnpm test
pnpm run bench
```

See [docs/CHECKS.md](docs/CHECKS.md) for rules and inline suppression, and [CHANGELOG.md](CHANGELOG.md) for release notes.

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
