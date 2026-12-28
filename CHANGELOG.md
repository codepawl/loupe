# Changelog

Notable changes to `@codepawlhq/loupe` are recorded here.

## Unreleased

- Detect SVG navigation connectors that cross the painted area of a separate icon. The finding identifies both the icon and the connector.
- Add Playwright `previewRepairs` for reversible CSS changes to inferred styles, overflowing cards and simple SVG connectors. A second audit checks the edits and rolls back failed attempts.

- Skip contrast warnings for text fully clipped by a collapsed CSS inset or a hidden overflow boundary. Partly visible labels still get checked.

- Add `--infer-design` and the `inferDesign` option for CLI, MCP and Playwright. Inspect repeated components for inconsistent spacing, typography and corner radii without supplying target values.

- Warn when multiple labels cross the bottom edge of a rounded card. Fix opaque RGB colors with a zero blue channel being treated as transparent.
- Add optional `designChecks` to Playwright audits for project-specific spacing, corner radius and font size.
- Reduce repeated layout work on pages with many links. Editor sessions can verify a thin strip of background after scrolling and report this as `edge`.
- Include background preparation and mutation tracking in editor benchmark totals.

## 0.7.0 (2026-12-28)

### Interaction and layout checks

- Warn when an invisible layer intercepts the center of a control or an expanded button leaves its panel hidden.
- Detect sticky bars that collide, covered anchors, bottom bars that hide content and pages that stay locked after a dialog closes.
- Check SVG contrast, clipping and alignment. Flag bright fields and panels on dark pages.
- Detect uneven card rows, misplaced footers, empty tables, stuck loading indicators and field text that clips or overlaps other controls.
- Recognize more drawer triggers and report warnings that appear after opening them. Use `--deep` for focus and pixel checks or `--probe-inputs` for isolated input checks.

### Project rules

- Capture a missed defect with `loupe miss start` and verify the CSS repair with `loupe miss finish`. Manage the resulting project checks with `loupe rules`.
- Pass `projectDir` to incremental audits to check clipped dialog actions, faint placeholders and squeezed text. Use `--no-receipt` to skip local history and counter updates.
- Reuse authentication for proof screenshots and include versioned measurements in new reports.

### Playwright and incremental scans

- Track nested fields, local DOM edits, appended rows, animations and fixed modal portals. Inspect `mode` and `reason` to identify full rescans.
- Reuse layout while typing on smaller pages and measured background colors when the relevant pixels stay unchanged. Inspect `path` to see which checks ran again.
- Recheck layout when media queries change, popovers open or canvases redraw. Track individual `::placeholder` edits and recheck visible rows after scrolling.
- Automatic Tab checks now pause in focused text editors to avoid committing drafts. Check `focusDeferred` and rescan after editing, or set `checkFocus: true` to force keyboard checks.

### Fixes and benchmarks

- Start repeated keyboard checks at the document boundary on pages with standard Tab order. Recheck focus rings after relevant row edits and account for short CSS transitions.
- Reduce false alarms for image sprites, closed sidebars, long navigation lists, scrollable tables and links inside reserved input padding.
- Show distinct warning types before repeated warnings fill the report. Reduce repeated spacing and hit tests.
- Add 16 paired scenarios across six viewport sizes and compare incremental reports with full audits on React apps.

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
