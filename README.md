# loupe

`loupe` checks rendered web pages for layout bugs, broken media, unlabeled controls, runtime errors, and dead interactions. It uses no project-specific selectors. AI coding agents and developers can run it after UI edits on desktop and mobile viewports.

## Install

Requires Node 20 or later and `pnpm`.

```bash
pnpm install
```

`loupe` uses Playwright (`playwright-core`). It tries `LOUPE_CHROME_PATH`, bundled Chromium, Google Chrome, and Microsoft Edge in that order.

## CLI usage

Check a running URL:

```bash
node bin/loupe.mjs --url http://127.0.0.1:5173
```

Check a local HTML file:

```bash
node bin/loupe.mjs --file path/to/index.html
```

Options:

- `--viewports <list>`: Comma-separated `WxH` sizes or presets (`desktop`, `narrow`, `mobile`). Defaults to `1280x720,390x844`.
- `--no-crawl`: Inspect only the initial paint. Skip clicking safe tabs, switches, and disclosures.
- `--max-states <n>`: Maximum interactive controls to click per viewport. Defaults to `8`.
- `--ready <js-expr>`: JavaScript expression to wait for before inspecting.
- `--wait <ms>`: Extra settle delay after load in milliseconds. Defaults to `400`.
- `--screenshots <dir>`: Output folder for annotated failure PNGs.
- `--strict-warnings`: Return exit code `1` on warnings as well as findings.
- `--json`: Print the full JSON report.

Exit codes: `0` when checks pass, `1` when findings fail, and `2` on invalid input or launch errors.

## Programmatic usage

```js
import { formatSummary, parseArguments, runProbe } from "@codepawlhq/loupe";

const options = parseArguments(["--url", "http://127.0.0.1:5173"]);
const result = await runProbe(options);
console.log(formatSummary(result));
```

## Checks

Findings fail the run:

- `horizontal-overflow`: Document scroll width exceeds the viewport width.
- `overlap`: Two visible interactive controls overlap at their shared center.
- `surface-overlap`: An interactive control overlaps chrome such as a header, nav bar, or sticky surface.
- `text-occluded`: A fixed top bar covers a heading or paragraph at the top of the page (`scrollY <= 2`).
- `viewport-clip`: An interactive control extends outside the viewport bounds.
- `broken-image`: A visible `<img>` finished loading with `naturalWidth === 0`.
- `unlabeled-control`: A button has no text, `aria-label`, `title`, or `aria-labelledby`.
- `disclosure-sibling-shift`: Opening a disclosure shifts another control in the same horizontal row vertically by more than 8px.
- `orphan-wrap`: A wrapping flex row of 3 to 12 controls drops 1 lone orphan item onto the last line.
- `nested-scroll`: A floating overlay contains both an outer and inner vertically scrollable element.
- `all-disabled-menu`: A visible floating menu has 2 or more items and every item is disabled.
- `undismissible-popover`: Opening a popover or dialog during crawl fails to close on outside click or `Escape`.
- Runtime errors: `pageerror`, `console.error`, and HTTP responses with status `400` or higher (except `/favicon.ico`).

Warnings are reported without failing unless `--strict-warnings` is set:

- `silent-truncation`: Text overflows a clipped box with no `title` tooltip.
- `tiny-target`: An interactive control is smaller than `20x20px`.
- `duplicate-control`: Simultaneous visible search inputs, redundant back controls when the top bar has one, or duplicate sibling button labels.
- Dead controls: Safe clicked controls produce no DOM, URL, state, or error change.

When a dialog is open (`dialog[open]`, `[role="dialog"]`, `[role="alertdialog"]`, or `[aria-modal="true"]`), checks scope inside that dialog and ignore full-screen backdrops. After probing a modal trigger, `loupe` dismisses the overlay with `Escape` before checking the next control. Already-selected tabs and pressed segmented switch buttons are skipped during crawling.

## Tests

```bash
pnpm test
```

`test/cli.test.mjs` covers argument parsing and summary formatting. `test/probe.test.mjs` runs real headless browser checks against temporary HTML fixtures. They cover clean pages, occlusion, sticky headers, modals, overlaps, switches, disclosures, overflow, broken images, and unlabeled buttons.

## License

MIT
