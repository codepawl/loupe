# Benchmark the layout detectors

Run these commands from the repository root with dependencies and Chrome installed.

```sh
node bench/rust/verify.mjs src/detectors/pairs.wasm
node bench/rust/prepare.mjs node_modules/.cache/loupe-local
node bench/rust/large.mjs node_modules/.cache/loupe-local node_modules/.cache/loupe-local/timings.json
```

The benchmark runs four copies of the same scanner. The baseline checks every pair. The Rust and JavaScript variants sort controls by vertical position and skip pairs outside the detector's range. The fourth copy runs the default scanner.

The default checks every pair below 48 controls, uses the JavaScript sweep from 48 to 767 and tries Rust from 768 up. These thresholds apply separately to each detector's input. Chrome still reads the DOM and tests clicks. If a page blocks WebAssembly, JavaScript runs the sweep. Both implementations fall back to checking every pair when the candidate count exceeds 262,144 pairs.

Each synthetic page contains 1,000 to 10,000 elements inside the body. The text, mixed and dense variants change the number of buttons. The timer covers the full `auditPage` call on an already loaded page, including DOM access, data transfer and report generation. It excludes browser launch, navigation and waiting for fonts before the test.

The first scan of each page goes into `cold`. Use the median of the five further scans in `ms`. The runner changes text between rounds and rotates execution order.

Each round compares all findings, warnings and pass status across variants. It also checks eight expected issue types and verifies that all five click probes reach the button during the CSS trial. The fixtures test scaling and regression risk. They cannot establish accuracy on arbitrary sites.

## Compare two versions with LayoutScope

Use the previous loupe source directory and a built LayoutScope checkout. Each copy needs access to its own dependencies. Pass the path to LayoutScope's browser detector and a writable JSON path.

```sh
node bench/rust/compare.mjs ../previous/src ../layoutscope/dist/browser-detector.js timings.json
```

The runner rotates the three engines on the same Chrome tab. It resets the keyboard starting point, scroll position and label before each measurement. Each page gets a first scan, five repeat scans and a separate check after repair. Append `smoke` to run a shorter check.

The fixtures repeat nine expected reports across eight categories. Both small buttons count individually. Their spacing counts as a separate issue. Compare each detector's rule and target in `issues` and inspect extra reports separately. The repair also gives the anchor a 32px target. An empty `repaired` list means the detector found nothing after those changes.

## Check incremental CSS edits

Run this command from the repository root with a writable output path.

```sh
node bench/rust/incremental.mjs incremental.json
```

The runner changes inline styles and stylesheet declarations on three 10,000-element lists. Every edit and reversal gets a fresh full audit on the same page. The script compares findings, warnings, pass status and viewport data. A final change to every row checks that the session falls back to a full scan.

The `total` field measures the edit and the incremental scan together. The `full` field measures only the subsequent reference audit. Both times use milliseconds. Session setup and the global edit have separate timings. Append `smoke` to run one round on the mixed list.

To include project rules, run `node bench/rust/incremental.mjs incremental.json local`. The runner creates a temporary project and activates all three rules. It adds a clipped dialog action, a faint placeholder and a narrow paragraph while keeping each list at 10,000 elements. It verifies that each repair changes the expected rule and each reversal restores the original report.

Use `local-smoke` for one round or `local-readonly` to skip history and counter writes. For a default run, unset `LOUPE_NO_RECEIPT` first. These pages contain persistent findings, so the benchmark excludes the cost of writing a passing snapshot.

## React lists and portals

These browser benchmarks use the production UMD builds of React and React DOM 18.3.1. The runtime package has no React dependency. Use an isolated npm prefix and expose it through `NODE_PATH`.

```sh
npm install --prefix .bench-react --ignore-scripts react@18.3.1 react-dom@18.3.1
NODE_PATH="$PWD/.bench-react/node_modules" node bench/rust/react.mjs inventory.json 3 inventory
NODE_PATH="$PWD/.bench-react/node_modules" node bench/rust/react.mjs tasks.json 3 tasks
```

Each page starts with 10,000 body elements. Inventory uses a mobile viewport with one button per row. Tasks uses a nested desktop list with three buttons per row. Adding rows, badges and portals changes the live count.

Each round contains 24 updates. It includes text replacement, insertion, removal, CSS changes, a paused height animation, a running opacity animation and a fixed modal created with `createPortal`. The final two updates resize the whole list and must trigger full audits.

The runner compares each report with a fresh full scan before saving the sample. Check that the file contains 24 samples per round and the process exits successfully. Divide the number of samples with `mode: "full"` by all samples to compute fallback rate. Initial setup has its own timing. Compare `scan` with `full` for audit latency and use `total` for the React update plus scan. Report latency across all samples as well as the incremental subset.

## Check focused editors

Run the nested React fixture after installing the React bundles above.

```sh
NODE_PATH="$PWD/.bench-react/node_modules" node bench/rust/react.mjs editor.json 3 editor
```

The fixture starts with 10,000 elements and eight wrappers around a list. Each round checks six editing steps, eight DOM updates and two CSS changes. The runner compares each step with a full scan and checks that the input keeps focus.

Run the public app comparison with Chrome installed and network access.

```sh
node bench/rust/live-editors.mjs live.json 2
```

The runner opens fresh contexts for TodoMVC, HN Search, React Hook Form and React Select. Add `todo`, `search`, `form` or `select` after the round count to test one site. The search demo sends sample queries to its public search service.

Each round records 19 updates and four separate setup scans. The `interactions` array holds six additional checks. TodoMVC gets a temporary invisible layer over the center of its input, then a pass-through fix. React Select gets four keyboard actions using Escape and ArrowDown.

Keep these checks separate from the 19 updates when comparing fallback rates. The injected layer exists only in the benchmark browser. The runner enables the three local rules and disables receipt writes. Timing includes the Playwright round trip. Page loading, actions, settling time and the reference audit sit outside the scan timer.

Compare findings, warnings, metrics and focus deferral in `checks`. The `preserved` flag checks focus, value, selection direction and field scrolling. Live pages can change between reads. Inspect mismatches and errors before interpreting latency. Count every full scan after setup as a fallback. Report `pixels` separately because those scans still run all DOM detectors.

### Measure editor preparation

Rows marked `prepared` used DOM checks completed between edits. Include every `refresh` in latency and fallback counts, even when only contrast required new screenshots.

| Field | Milliseconds measured |
| --- | --- |
| `scan` | Elapsed time of the public call, including any fallback. |
| `preparationMs` | Browser work during the preceding pause, including mutation callbacks with preparation enabled and interrupted passes. |
| `scanPlusPreparation` | Sum of the two timings. Excludes time spent waiting for the page to settle. |

Set `LOUPE_BENCH_IDLE=0` to disable preparation. Use the same app, actions and round count for each comparison. The runner waits 1,150 ms on HN Search and 400 ms elsewhere before calling `scan()`. An immediate call can take longer.

Count `edge` separately from `pixels`. It takes a fresh screenshot of the exposed strip after scrolling. Include this capture and every fallback in the total. Report the initial scan separately. Compare warnings as well as findings because small changes in gradient colors can change contrast ratios.

## Rebuild the bundled module

The package includes the compiled module. To rebuild it with Rust, run the following commands and repeat the checks above.

```sh
rustup target add wasm32-unknown-unknown
rustc --target wasm32-unknown-unknown --crate-type cdylib -C opt-level=3 -C panic=abort -C strip=symbols -o src/detectors/pairs.wasm bench/rust/pairs.rs
```
