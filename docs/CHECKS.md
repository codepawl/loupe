# Checks Reference

`loupe` runs deterministic DOM, geometry, visual, CDP, and interaction detectors with zero project-specific selectors. `src/inspect.mjs` composes the in-page detectors into one CSP-safe function without `eval`.

## Inline suppression and CSS blame

Add `data-loupe-ignore="rule-name"` on an element to suppress known exceptions inline. Pass a comma-separated list or `*` to suppress all rules on that element.

When a finding has a CSS root cause, `loupe` lazily queries CDP `CSS.getMatchedStylesForNode` and prints the winning rule and line number (`css: billing.css:73 .card.cramped-card { padding: 2px 3px }`). Clean pages pay zero CDP style-lookup cost.

On local dev servers (React, Vue, Svelte, or Astro), `loupe` also extracts normalized component source paths such as `src/components/Topbar.tsx:42` when available.

When a dialog is open (`dialog[open]`, `[role="dialog"]`, `[role="alertdialog"]`, or `[aria-modal="true"]`), checks scope inside the dialog and ignore full-screen backdrops. Failure screenshots capture the page before dismissing open or stuck overlays.

## State checks

| Area | Findings | Warnings |
| --- | --- | --- |
| Icons | `invisible-icon` below 1.6 contrast, `svg-viewbox-clipped` | `icon-off-center`, low contrast below 2.5, uncertain gradient contrast |
| Scrolling | `sticky-collision`, `bottom-bar-permanent-occlusion`, `anchor-occluded`, `stuck-scroll-lock` | |
| Interaction | | `click-center-blocked`, `expanded-panel-hidden` |
| Forms | `input-icon-overlap`, `validation-overlap` | `input-text-clipped`, `placeholder-clipped` |
| Theme | | `dark-mode-white-input`, `dark-mode-white-island` |
| Lists | | `uneven-card-row`, `misaligned-card-footer`, `raw-empty-table` |
| Loading | | `stuck-loading-state` when the main area still shows a loader after an extra 600 ms |

The geometry pass samples up to 40 visible monochrome icons between 10 and 48 CSS pixels. Deep mode compares screenshots with and without up to three gradient icons per inspection. Card checks compare surfaced siblings of equal width in the same row. An intentional light section can use `data-theme="light"`.

New checks attach a versioned `evidence` object to the JSON report. For example, a white icon on white can yield this measurement.

```json
{"schemaVersion":1,"state":"base","metric":"contrastRatio","value":1,"threshold":1.6,"viewport":[1280,720]}
```

The outer `kind` identifies the rule. The outer report can contain page text, source paths and selectors. Keep those fields local. Measurements do not store field values, screenshots or page text. This version does not generate rules or write a history of page snapshots.

## Blocked buttons

When a layer covers a control, `click-intercepted` checks the center and four points inside the visible bounds. If all five hit the same layer, loupe can temporarily apply `pointer-events: none` to that layer. Eligible layers include transparent overlays and an ancestor's `::before` or `::after`.

For a fully covered control, loupe verifies that all five points reach it during the trial and the original targets return afterward. The CLI prints the tested CSS and hit counts. JSON includes them in `finding.hitTest`. The original finding still fails the run.

When an edge works but the center hits an invisible layer, loupe tries the same change at the center alone. A successful trial produces a `click-center-blocked` warning with `hitTest.samples` set to `1`.

The probe uses `document.elementFromPoint`. It does not dispatch clicks, test event handlers or edit files. A successful trial confirms the hit targets at those points. An overlay can still serve a purpose elsewhere on the page.

The `expanded-panel-hidden` warning checks a button with `aria-expanded="true"` and a single `aria-controls` target. The panel must still have `display: none` after its animations finish. Missing targets and ambiguous IDs do not qualify.

Loupe tries up to 12 rules per inspection. It skips ambiguous selectors and withholds a trial if a second layer still blocks any point.

## Findings (fail the run)

Findings return exit code `1`.

### Layout and responsive geometry

| Rule | What it catches |
| --- | --- |
| `horizontal-overflow` | Document scroll width exceeds the viewport width. |
| `backdrop-gap` | Wide decorative backdrop or `object-fit: contain` media leaves blank side bands on wide viewports. |
| `cramped-spacing` | Text or controls sit too tightly against borders inside cards, pills, or squeezed headings. |
| `overlap` | Two visible interactive controls in the same layer overlap at their shared center. |
| `surface-overlap` | An interactive control overlaps chrome such as a header, nav bar, or sticky surface. |
| `text-occluded` | A fixed top bar covers a heading or paragraph at the top of the page (`scrollY <= 2`). |
| `text-collision` | Two separate text nodes visibly collide in the same layer. |
| `bad-control-wrap` | A compact header, nav, toolbar, or tab control wraps onto 2 or more lines. |
| `grid-blowout` | A child overflows an `overflow-x: visible` grid or bordered container without a clipping ancestor. |
| `viewport-clip` | An interactive control extends outside the viewport bounds. |
| `orphan-wrap` | A wrapping flex row of 3 to 12 controls drops 1 lone item onto the last line. |
| `sibling-size-mismatch` | Same-row icon-only buttons differ in width or height by `3px` or more. |
| `asymmetric-sibling-alignment` | Full-width peer controls inside a sidebar `aside` drift by `2px` to `8px` in width. |
| `transformed-fixed-trap` | A `position: fixed` element sits under a `transform`, `filter`, `perspective`, `backdrop-filter`, or `contain` ancestor. |
| `stacking-context-clip` | A popup or menu is clipped by an ancestor with `overflow: hidden` or `overflow: clip`. |
| `empty-layout-pane` | A semantic pane (`aside`, `nav`, `section`) or layout column renders empty with zero visible content. |
| `main-content-collapsed` | A narrow viewport collapses the main content pane while a secondary pane stays visible. |

### Interactive states and focus

| Rule | What it catches |
| --- | --- |
| `disclosure-sibling-shift` | Opening a disclosure shifts a horizontal peer control vertically by more than `8px`. |
| `popover-covers-trigger` | An opened popover or menu covers the trigger button that opened it. |
| `nested-scroll` | A floating overlay contains both an outer and inner vertically scrollable element. |
| `all-disabled-menu` | A visible floating menu has 2 or more items and every item is disabled. |
| `undismissible-popover` | An opened popover or dialog fails to close on outside click or `Escape`. |
| `focus-trap` | Pressing `Tab` inside an open modal escapes focus to the background page. |
| `focus-obscured` | Tabbed focus lands behind fixed or sticky chrome (WCAG 2.2 SC 2.4.11). While a modal is open, this check covers controls inside it. |
| `broken-anchor-link` | A visible `href="#id"` link points to a missing target element. |
| `click-intercepted` | An enabled visible control has `pointer-events: none` or is covered by another element. |
| `click-error` | Clicking a safe control during crawl triggers a runtime error. |

### Visual, media, and copy

| Rule | What it catches |
| --- | --- |
| `contrast-check` | Critically low text contrast (`< 2.5:1` normal, `< 2.0:1` large) against composited background. |
| `pixel-contrast` | Dual-capture rendered text over images, videos, canvases, gradients, or blur fails AA contrast. |
| `chrome-budget` | Persistent fixed or sticky bars cover `>= 25%` mobile or `>= 30%` desktop viewport height. |
| `placeholder-copy` | Visible text contains leaked tokens such as `[object Object]`, `Invalid Date`, `Lorem ipsum`, or `$NaN`. |
| `distorted-image` | A visible raster `<img>` is stretched by `1.35x` or more via `object-fit: fill`. |
| `broken-image` | A visible `<img>` finishes loading with `naturalWidth === 0`. |
| `unlabeled-control` | A button lacks label text, an image alternative, `aria-label`, `title` or `aria-labelledby`. Icons inside `aria-hidden="true"` do not count as labels. |
| `unlabeled-input` | A visible form control (`input`, `select`, `textarea`) has no label, `aria-label`, `title`, or `placeholder`. |
| `dark-mode-native-control-mismatch` | A dark page lacks `color-scheme: dark`, leaving native controls light. |

### Runtime, loading, CDP, and regressions

| Rule | What it catches |
| --- | --- |
| `hydration-mismatch` | Runtime errors report React, Next, Vue, Nuxt, Svelte, or Angular SSR hydration mismatches. |
| `failed-stylesheet` | An active stylesheet fails to load (network error, HTTP `>= 400`, or `link.sheet === null`). |
| `webfont-failure` | A webfont fails to load (HTTP `>= 400`, network error, or `FontFace.status === "error"`). |
| `layout-shift` | Session-window Cumulative Layout Shift (CLS) reaches `>= 0.25`. |
| `mixed-content` | CDP detects a blocked insecure HTTP subresource on an HTTPS page. |
| `cors-error` | CDP detects a cross-origin resource failure (non-warning). |
| `baseline-bloat` | Chrome height, button count, or badge pill count grows past threshold versus `--baseline`. |
| `a11y` | Opt-in `--a11y` critical or serious `axe-core` violation. Filter with `a11y:<rule-id>`. |
| `page-error` | Uncaught runtime JavaScript exception. |
| `console-error` | Error logged through `console.error`. |
| `http-error` | Network response with status `>= 400` (excludes `/favicon.ico`). |

## Warnings (fail only with `--strict-warnings`)

| Rule | What it catches |
| --- | --- |
| `sibling-size-mismatch` | Same-row peer text buttons in the same tier differ in height by `3px` or more. |
| `asymmetric-sibling-alignment` | Full-width peer controls in a column drift by `2px` to `8px` in left, right, or width. |
| `vertical-align-drift` | Flex rows, inline rows, mixed fonts, or icons drift vertically or miss baseline alignment. |
| `column-action-misaligned` | Trailing row action buttons misalign horizontally across stacked rows. |
| `hover-geometry-shift` | Hovering a control changes its padding, border, or bounding box geometry. |
| `trigger-position-jump` | Expanding a disclosure shifts its own trigger button position. |
| `prose-block-cramped` | Tables, code blocks, or blockquotes lack vertical margin above or below. |
| `gestalt-proximity-violation` | Form labels or headings sit closer to the preceding block than to their own target. |
| `non-concentric-radius` | Nested corner-hugging surfaces use pinched radii instead of concentric outer minus inset math. |
| `orphan-radio-input` | Standalone unnamed radio input or unchecked lone radio that cannot be unselected. |
| `destructive-cta-adjacent` | Destructive button touches a primary confirm CTA or shares similar styling within `12px`. |
| `click-center-blocked` | An invisible layer blocks the center of a control while an edge still works. |
| `expanded-panel-hidden` | An expanded button points to one identifiable panel that still has `display: none`. |
| `double-leading-icon` | Collapsible button stacks 2 or more leading SVG icons before its text label. |
| `status-badge-noise` | Repeated list or table rows stamp routine status pills across most rows instead of reserving badges for exceptions. |
| `decorative-left-border` | Sibling cards use repeated or rainbow thick colored left accent borders without semantic meaning. |
| `nested-modal` | Two or more distinct modal dialogs remain open simultaneously in a nested stack. |
| `narrow-row-hit-target` | Repeated list rows stay inert except for a small trailing link or icon trigger. |
| `premature-empty-state-flash` | Main content flashes an empty-state phrase during load before real content renders. |
| `skeleton-thrash` | Loading UI switches across multiple skeleton phases or changes grid/list shape before settling. |
| `contrast-check` | Text contrast falls below WCAG AA (`4.5:1` normal, `3.0:1` large) above critical floor. |
| `apca-contrast` | APCA (`0.0.98G-4g`) perceptual contrast warning on dark-mode body text or thin fonts (`<= 300`). |
| `chrome-budget` | Multiple persistent bars cover `>= 20%` mobile or `>= 23%` desktop viewport height. |
| `badge-pill-sprawl` | One container holds `5` or more compact pill badges. |
| `action-overload` | A toolbar exposes `8` or more peer actions or `2` or more competing primary CTAs. |
| `unlabeled-input` | A form control relies only on `placeholder` text without a real label. |
| `crowded-targets` | Small interactive targets (`< 24x24px`) sit closer than `24px` center-to-center (WCAG 2.2 SC 2.5.8). |
| `nested-card-depth` | Bordered or elevated cards nest `3` or more levels deep. |
| `weak-hierarchy` | Flat or inverted `h1` size, micro text under `10px`, overly wide prose, or narrow text columns. |
| `missing-alt-text` | A visible loaded `<img>` has no `alt` attribute (use `alt=""` for decorative images). |
| `unsized-media` | An image or video lacks intrinsic `width`/`height` attributes or `aspect-ratio`. |
| `focus-visible` | Tabbed focus shows no outline or visual style change on the control, pseudos, parent, or first child. |
| `silent-truncation` | Text overflows a clipped box with no `title` tooltip. |
| `tiny-target` | A control measures under 24 CSS pixels on mobile or under 20 on desktop. Compact controls below 24 on both axes also trigger this check. Exemptions include inline text links, controls with a large clickable label and isolated native text buttons with automatic height at least 20px and width at least 24px. |
| `viewport-meta` | A narrow touch device displays a scaled page without a viewport meta tag. |
| `tiny-text` | A paragraph or list item with at least 24 characters uses text smaller than 11px on mobile. |
| `small-input-font` | An editable mobile field uses text smaller than 16px. Check zoom behavior on focus. |
| `clipped-content` | A container cuts off a grid item, table, positioned label or line of text. |
| `blank-canvas` | A large canvas has no visible pixels in a 64 by 32 sample. The check samples up to eight canvases. |
| `text-collision` | Below the fold, an absolutely positioned label overlaps a line of text within the next viewport. This warning uses geometry without scrolling the page. |
| `duplicate-control` | Duplicate search inputs, redundant back buttons, or identical sibling button labels. |
| `slop-copy` | Opt-in (`--slop-copy`, on in `landing`) warning for generic AI marketing slogans. |
| `dark-mode-native-control-mismatch` | Scrollable dark page lacks `color-scheme: dark` or custom scrollbar styling. |
| `layout-shift` | Session-window CLS falls in the `0.10` to `0.24` range. |
| `long-animation-frame` | Forced style or layout work exceeds `50ms` in an animation frame. |
| `reduced-motion-ignored` | Infinite or long animations do not pause under `prefers-reduced-motion: reduce`. |
| `quirks-mode` | CDP detects a missing or malformed `<!doctype html>` declaration. |
| `csp-violation` | CDP detects an enforced Content Security Policy violation. |
| `webfont-fallback` | A declared `@font-face` family fails to render and falls back to a system font. |
| `login-wall` | `--discover` hits an unauthenticated login redirect without `--storage-state` or `--header`. |
| `a11y` | Opt-in `--a11y` moderate or minor `axe-core` violation. |
| `dead-control` | A safe clicked control produces no DOM, URL, state, or error change. |
