# Changelog

Notable changes to `@codepawlhq/loupe` are recorded here.

## 0.7.0 (unreleased)

- Repeated keyboard checks now start at the document boundary on pages with standard Tab order. Row edits trigger another check when styles can change focus rings.
- Editor sessions recheck layout after media queries change, popovers open or canvases redraw. They can also reuse layout when callers set `checkFocus: false`.
- Added warnings for invisible layers that block center clicks and expanded buttons whose controlled panels stay hidden.
- Editor sessions can reuse measured background colors across focus changes, list edits and vertical scrolling. Keyboard checks resume when editing ends.
- Focus checks read the final CSS values of short transitions when Chrome delays the first frame.
- Incremental audits now track focused fields in nested lists. Smaller pages can reuse layout checks while typing and pixel evidence when the background stays unchanged.
- Spacing checks now collect nearby controls once per container. Hit tests stop as soon as a sample rules out full obstruction.
- Incremental audits can follow local DOM edits, appended rows, bounded animations and fixed modal portals in independent lists. Reports explain when a full scan was needed.
- Playwright audits now defer automatic keyboard checks in focused text editors to avoid closing them. Check `focusDeferred` or set `checkFocus: true` to run Tab checks explicitly.

- Incremental Playwright audits now support all three project checks through the optional `projectDir` setting. They track edits to individual `::placeholder` styles and recheck visible rows after a scroll.
- Fix false alarms for image sprites, closed sidebars, long navigation lists and links inside reserved input padding. Show distinct warning types before repeated warnings fill the report.

- Capture missed UI defects and verify CSS fixes with `loupe miss`. Manage project warnings and findings with `loupe rules`. Use `--no-receipt` to skip local scan history and counter updates.
- Reuse authentication for proof screenshots. Wait for the border transition after blur before reporting a missing focus indicator.

- Added SVG contrast, clipping and alignment checks. Dark pages now get separate checks for bright fields and panels.
- Added checks for uneven card rows, misplaced footers, empty tables, loading indicators and field text that clips or overlaps other controls.
- Added scroll checks for sticky collisions, covered anchors, bottom bars and pages that stay locked after a dialog closes.
- The crawler recognizes more drawer buttons and reports new warnings from opened states. `--deep` adds focus and pixel checks.
- Added `--probe-inputs` for isolated input checks and versioned measurements on new reports.
- Expanded the benchmark with 16 paired scenarios across six viewport sizes. Excluded horizontal scrolling table wrappers from the cramped text check.

## 0.6.0 (2026-12-27)

### Added

- The experimental Playwright API `createIncrementalAudit(page, rowSelector)` rechecks local CSS edits on static lists. Reports show the scan mode and explain any fallback.
- For blocked controls, loupe can try a temporary CSS rule, retest five points and restore the original rule. The report includes the tested CSS and hit counts in `finding.hitTest`.
- New UI checks cover nested modals, narrow row targets, repeated status badges and decorative left borders.
- Load checks catch premature empty states and repeated skeleton changes.
- The craft rubric asks reviewers to check label clarity, remove unnecessary elements and identify the main decision on each screen.

### Changed

- Large layout checks use a bundled Rust/WebAssembly module to narrow candidate pairs. JavaScript handles pages that block WebAssembly. Users do not need Rust.
- Full scans reuse DOM and style reads within an audit and reduce repeated work in focus and pixel contrast checks.

### Fixed

- Hit testing now catches transparent overlays with a background color and zero opacity.
- Visibility checks skip hidden content in closed `details` elements. Click checks account for sticky controls after scrolling.
- Spacing checks limit repeated reports along the same visible edge. Hidden icon text no longer counts as a button label.

### Known issue

- On Linux CI, `cramped-spacing` flagged a clean scrollable table in the benchmark. The same fixture passed on Windows.

## 0.5.0 (2026-12-26)

- Added mixed-font `Range` text and icon alignment checks to `vertical-align-drift`, covering centered flex rows, inline rows, and compact metadata rows.
- Added `gestalt-proximity-violation` for inverted form label and heading spacing, with hint, divider, and kicker guards.
- Added `non-concentric-radius` for pinched nested rounded corners, reporting each corner independently with a suggested pixel radius.
- Added UX idiom warnings `orphan-radio-input`, `destructive-cta-adjacent`, and `double-leading-icon`.
- Added the interactive SCW Study 2 and coverage-gated walkthrough protocol to `buildVlmHandoff` and MCP `vlm_handoff` via `mode` (`craft`, `walkthrough`, or `both`) and `userGoal`.
- Added atomic run receipts at `~/.cache/loupe/last-run.json` (override with `LOUPE_LAST_RUN_FILE`) so external verification hooks read real pass, fail, and warning counts.
- Added monochrome `loupe` marks, real light and dark hero previews, a minimal `README.md`, and split `docs/CLI.md`, `docs/CHECKS.md`, and `BENCHMARKS.md`.
- Fixed `tasteBankDir` passthrough in `normalizeProbeOptions`.

## 0.4.0 (2026-12-25)

- Added default-pass dual-capture `pixel-contrast`, CDP audits (`quirks-mode`, `mixed-content`, `csp-violation`, `cors-error`, `webfont-fallback`), `--sweep`, `--serve`, `--discover`, and `login-wall` checks.
- Added `@codepawlhq/loupe/playwright` (`auditPage`, `withLoupe`), `loupe storybook`, and `--vlm-handoff`.
- Added `transformed-fixed-trap`, `stacking-context-clip`, `unsized-media`, `long-animation-frame`, `reduced-motion-ignored`, and 6 desktop layout rules (`popover-covers-trigger`, `trigger-position-jump`, `empty-layout-pane`, `main-content-collapsed`, `vertical-align-drift`, `column-action-misaligned`, `hover-geometry-shift`, `prose-block-cramped`).

## 0.3.0 (2026-12-25)

- Added lazy CDP CSS rule blame, `data-loupe-ignore` inline suppression, `--storage-state`, `--header`, and `--format github|sarif`.
- Added `broken-anchor-link`, `click-intercepted`, `apca-contrast`, `failed-stylesheet`, `webfont-failure`, `dark-mode-native-control-mismatch`, `focus-obscured`, `layout-shift`, and `hydration-mismatch`.
