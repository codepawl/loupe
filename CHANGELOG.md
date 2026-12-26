# Changelog

Notable changes to `@codepawlhq/loupe` are recorded here.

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
