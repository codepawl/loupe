const FIX_HINTS = Object.freeze({
    "invisible-icon": "Check the SVG fill and stroke against the rendered button background.",
    "connector-icon-overlap": "Start the connector below the icon and leave a gap before the first branch.",
    "svg-viewbox-clipped": "Expand the viewBox or move the artwork inside its bounds.",
    "icon-off-center": "Center the icon within the control and check asymmetric padding.",
    "stuck-scroll-lock": "Restore the original overflow and positioning when the dialog closes.",
    "sticky-collision": "Offset the second sticky bar by the height of the first.",
    "anchor-occluded": "Reserve space above the target with scroll-margin-top.",
    "bottom-bar-permanent-occlusion": "Add enough scrollable space below the last control to clear the fixed bar.",
    "dark-mode-white-input": "Check the field background and color-scheme in dark mode.",
    "dark-mode-white-island": "Check whether this surface should inherit the dark theme.",
    "input-icon-overlap": "Reserve space for the icon in the input padding.",
    "validation-overlap": "Keep error messages in the layout flow below their fields.",
    "input-text-clipped": "Increase the field height or reduce vertical padding.",
    "placeholder-clipped": "Shorten the placeholder or increase the available text width.",
    "uneven-card-row": "Check whether cards should stretch to the height of their row.",
    "misaligned-card-footer": "Align the footers within each row.",
    "raw-empty-table": "Provide an empty state when no records match.",
    "stuck-loading-state": "Check the pending request and the transition out of the loading state.",
    overlap: "Separate positioning or adjust flex/grid gap so controls do not collide.",
    "surface-overlap": "Add top/bottom padding or adjust z-index so content clears fixed chrome.",
    "text-occluded": "Add top padding or scroll-margin-top equal to fixed header height.",
    "text-collision": "Move overlapping badge/label into normal flex flow instead of absolute positioning.",
    "bad-control-wrap": "Add white-space: nowrap, shorten the label, or widen the bar container.",
    "grid-blowout": "Add min-width: 0 on grid/flex children and overflow-x: auto on wide blocks.",
    "viewport-clip": "Allow wrapping or cap width to 100% so the control stays inside the viewport.",
    "horizontal-overflow": "Find elements wider than the viewport and apply max-width: 100% or overflow-x: auto.",
    "orphan-wrap": "Shorten labels, switch to balanced grid columns, or adjust container width.",
    "sibling-size-mismatch": "Unify width/height utility classes across peer controls on the same row.",
    "asymmetric-sibling-alignment": "Remove uneven padding/margin wrappers (such as pr-0.5) inside the column.",
    "contrast-check": "Darken text or lighten background to reach >= 4.5:1 (3.0:1 for large text).",
    "chrome-budget": "Collapse secondary banners/bars or switch persistent bars to normal scrolling flow.",
    "badge-pill-sprawl": "Keep only 1 to 2 essential badges per card and move metadata into plain text.",
    "action-overload": "Group secondary actions into a menu and keep a single high-emphasis primary CTA.",
    "placeholder-copy": "Replace leaked fallback tokens or guard null/NaN formatting before rendering.",
    "slop-copy": "Replace generic AI marketing slogans with concrete product facts, numbers, or actions.",
    a11y: "Fix the reported axe-core accessibility violation (ARIA role, label, lang, or semantics).",
    "hydration-mismatch": "Ensure SSR markup and initial client render produce identical DOM (avoid Date.now/random/window checks during render).",
    "failed-stylesheet": "Verify the stylesheet URL returns HTTP 200 and has no CORS/network error.",
    "webfont-failure": "Verify the @font-face font URL returns HTTP 200 with valid CORS headers.",
    "layout-shift": "Reserve intrinsic width/height or aspect-ratio on images, embeds, and async slots to keep CLS < 0.10.",
    "broken-anchor-link": "Add a matching id attribute for the fragment target or update the href.",
    "click-center-blocked": "Move the invisible layer away from the control or let pointer events pass through it.",
    "expanded-panel-hidden": "Keep aria-expanded in sync with the visibility of the controlled panel.",
    "click-intercepted": "Fix pointer-events or stacking order (z-index) so no invisible overlay intercepts clicks.",
    "dark-mode-native-control-mismatch": "Set color-scheme: dark on :root (or the dark theme class) so native inputs and scrollbars match the dark surface.",
    "apca-contrast": "Increase foreground/background luminance separation (especially thin fonts and light-on-dark copy).",
    "focus-obscured": "Add scroll-margin-top/bottom matching fixed/sticky chrome so tabbed focus is never hidden (WCAG 2.2 SC 2.4.11).",
    "pixel-contrast": "Add a dark/light scrim or solid surface behind text over images/gradients to reach WCAG AA contrast.",
    "quirks-mode": "Add <!doctype html> as the very first line of the document.",
    "mixed-content": "Serve subresources over HTTPS instead of insecure HTTP URLs.",
    "csp-violation": "Update the Content-Security-Policy header or remove the blocked inline/external resource.",
    "cors-error": "Add matching Access-Control-Allow-Origin headers or load the resource from the same origin.",
    "webfont-fallback": "Verify the @font-face font URL loads cleanly with valid CORS headers and matching font-family name.",
    "transformed-fixed-trap": "Move the position: fixed element outside any ancestor with transform, filter, perspective, backdrop-filter, or contain.",
    "stacking-context-clip": "Render popups/menus in a portal outside overflow: hidden|clip ancestors or remove overflow clipping.",
    "unsized-media": "Add explicit width and height attributes or CSS aspect-ratio to prevent layout shifts while images load.",
    "long-animation-frame": "Avoid synchronous layout reads/writes inside scroll or animation handlers to keep forcedStyleAndLayoutDuration < 50ms.",
    "reduced-motion-ignored": "Pause or shorten infinite/long animations inside @media (prefers-reduced-motion: reduce).",
    "login-wall": "Pass --storage-state <auth.json> or --header to audit authenticated pages behind the login wall.",
    "popover-covers-trigger": "Flip or offset the popover/menu so it opens beside or below the trigger instead of covering it.",
    "empty-layout-pane": "Hide empty sidebar/pane containers when they have no content (check conditional rendering truthiness).",
    "main-content-collapsed": "Collapse secondary sidebars first on narrow viewports so main content remains visible.",
    "vertical-align-drift": "Match vertical-align, align-items: center, and line-height, or remove vertical offsets across mixed fonts and icons.",
    "column-action-misaligned": "Place row actions in a fixed-width trailing flex/grid column so buttons align vertically across rows.",
    "hover-geometry-shift": "Avoid changing padding/border width or using unaligned negative margins on :hover.",
    "trigger-position-jump": "Keep trigger container height stable or render expanded details below/outside the button row.",
    "prose-block-cramped": "Add at least 8 to 16px vertical margin above and below tables, code blocks, and blockquotes.",
    "gestalt-proximity-violation": "Make between-group spacing larger than within-group spacing (for example smaller label-to-input gap and larger field-to-field gap).",
    "non-concentric-radius": "Match inner border radius to max(0px, outer radius minus outer inset) so nested curves stay concentric.",
    "orphan-radio-input": "Give standalone choices a checkbox or group 2 or more sibling radio inputs under the same name.",
    "destructive-cta-adjacent": "Separate destructive buttons from primary confirm CTAs with wider spacing and distinct visual styling.",
    "double-leading-icon": "Collapse stacked leading icons into one state-swapping icon or move the disclosure chevron after the label.",
    "status-badge-noise": "Remove routine status pills from normal rows and keep colored badges only for exceptions.",
    "decorative-left-border": "Remove thick colored left accent borders from sibling cards and rely on clean neutral framing or typography.",
    "nested-modal": "Flatten stacked modals into a single dialog with inline pickers, comboboxes, or step views.",
    "narrow-row-hit-target": "Make the entire list row clickable (for example with a stretched ::after link) instead of a small trailing View link.",
    "premature-empty-state-flash": "Keep the loading skeleton active until data arrives instead of flashing an empty state first.",
    "skeleton-thrash": "Render one shape-matched loading skeleton that mirrors the final layout until content settles.",
    "distorted-image": "Set object-fit: cover or object-fit: contain instead of object-fit: fill.",
    "backdrop-gap": "Use inset-inline: 0; width: 100%; and object-fit: cover on full-bleed backdrops instead of capping width (for example max-width or min(1680px, 100vw)).",
    "cramped-spacing": "Increase inner padding or gap between text and borders (or remove redundant nested borders) so content has comfortable breathing room.",
    "broken-image": "Verify the image URL/path exists and returns HTTP 200.",
    "missing-alt-text": 'Add descriptive alt text, or alt="" for decorative images.',
    "unlabeled-control": "Add visible text, aria-label, title, or aria-labelledby to the button.",
    "unlabeled-input": "Attach a <label for=...> element or aria-label instead of relying on placeholder.",
    "crowded-targets": "Increase target size to >= 24x24px or add spacing so centers are >= 24px apart.",
    "clipped-content": "Let the content wrap or make the container scrollable.",
    "blank-canvas": "Check the drawing code and data loading after the page settles.",
    "tiny-target": "Increase hit area padding to at least 24x24px (44x44px recommended on mobile).",
    "nested-card-depth": "Flatten nested bordered/elevated cards to 1 to 2 visual levels using spacing.",
    "weak-hierarchy": "Scale H1 above body copy, keep body text >= 12px, and constrain prose near 60 to 65ch.",
    "silent-truncation": "Allow text to wrap or add a title tooltip with the full text.",
    "duplicate-control": "Remove redundant search/back/duplicate action controls in the same view.",
    "nested-scroll": "Keep one vertical scroll container inside floating overlays.",
    "all-disabled-menu": "Hide or explain empty/disabled menus instead of opening a dead popover.",
    "undismissible-popover": "Close popovers/dialogs on outside click and Escape key.",
    "focus-trap": "Use native <dialog>.showModal() or trap Tab/Shift+Tab inside the modal container.",
    "focus-visible": "Keep a visible :focus-visible outline or ring (for example outline or box-shadow).",
    "baseline-bloat": "Remove unnecessary controls, badges, or persistent chrome introduced since baseline.",
    "text-load": "Show the thing or its shape instead of prose: keep first-viewport words <= 40, card body <= 12, and replace 3+ repeated text-only cards with real visuals.",
    "disclosure-sibling-shift": "Render disclosure content outside the horizontal row or align items-start.",
    "page-error": "Fix the uncaught runtime JavaScript exception.",
    "console-error": "Resolve the error logged to the browser console.",
    "http-error": "Fix the failing network request returning HTTP >= 400.",
});

function formatHitTest(hitTest) {
    const { before, during, restored, samples } = hitTest;
    return `hits: ${before}/${samples} before, ${during}/${samples} with temporary CSS, ${restored}/${samples} after rollback`;
}

function appendFix(lines, finding) {
    if (finding.hitTest) {
        lines.push(`  trial: ${finding.hitTest.css}`);
        lines.push(`  ${formatHitTest(finding.hitTest)}`);
    } else if (FIX_HINTS[finding.kind]) {
        lines.push(`  fix: ${FIX_HINTS[finding.kind]}`);
    }
}

export function formatFindingDetail(finding) {
    if (
        finding.kind === "overlap" ||
        finding.kind === "surface-overlap" ||
        finding.kind === "text-occluded" ||
        finding.kind === "text-collision"
    ) {
        const pointText = Array.isArray(finding.point) ? ` at ${finding.point.join(",")}` : "";
        return `${finding.first} overlaps ${finding.second} (${finding.overlap}${pointText})`;
    }
    return finding.message || `${finding.element || ""} ${finding.sides ? finding.sides.join(",") : finding.src || ""}`.trim();
}

function formatTruncationLine(totalCount, shownCount, label, indent) {
    const remaining = totalCount - shownCount;
    if (remaining <= 0) {
        return null;
    }
    return `${indent}... and ${remaining} more ${label}`;
}

export function formatSummary(result) {
    const durationText = typeof result.durationMs === "number" ? ` in ${(result.durationMs / 1000).toFixed(1)}s` : "";
    const stressText = result.stress ? " [stress 1.5x]" : "";
    const lines = [
        `loupe ${result.passed ? "PASS" : "FAIL"}${stressText} (${result.totalFindings} findings, ${result.totalWarnings} warnings)${durationText} -> ${result.url}`,
    ];
    if (result.baseline) {
        const diff = result.baseline;
        lines.push(
            `  baseline: ${diff.regressed ? "REGRESSED" : "OK"} (new=${diff.newFindingsCount}, resolved=${diff.resolvedFindingsCount}, unchanged=${diff.unchangedFindingsCount}, bloat=${diff.bloatCount}, newWarnings=${diff.newWarningsCount})`
        );
        for (const viewportDiff of diff.viewports || []) {
            for (const item of viewportDiff.bloat || []) {
                lines.push(`    - [baseline-bloat] [${viewportDiff.viewport}] ${item.message}`);
            }
            for (const item of (viewportDiff.newFindings || []).slice(0, 6)) {
                lines.push(`    - [new:${item.kind}] [${viewportDiff.viewport}] ${formatFindingDetail(item)}`);
            }
        }
    }
    for (const report of result.viewports) {
        lines.push(
            `  [${report.viewport}] interactive=${report.base.interactiveCount} findings=${report.base.findingsTotal} runtimeErrors=${report.runtimeErrors.length} warnings=${report.base.warningsTotal} deadControls=${report.deadControls.length}`
        );
        const shownRuntimeErrors = report.runtimeErrors.slice(0, 5);
        for (const runtimeError of shownRuntimeErrors) {
            lines.push(`    - [${runtimeError.kind}] ${runtimeError.message || `${runtimeError.status} ${runtimeError.url}`}`);
        }
        const runtimeOverflow = formatTruncationLine(report.runtimeErrors.length, shownRuntimeErrors.length, "runtime errors", "    ");
        if (runtimeOverflow) {
            lines.push(runtimeOverflow);
        }

        const shownFindings = report.base.findings.slice(0, 8);
        for (const finding of shownFindings) {
            const sourceSuffix = finding.source ? ` (${finding.source})` : "";
            const cssSuffix = finding.cssRule ? ` [css: ${finding.cssRule}]` : "";
            lines.push(`    - [${finding.kind}] ${formatFindingDetail(finding)}${sourceSuffix}${cssSuffix}`);
            if (finding.hitTest) {
                lines.push(`      trial: ${finding.hitTest.css} (${formatHitTest(finding.hitTest)})`);
            }
        }
        const baseFindingsTotal = Math.max(report.base.findingsTotal, report.base.findings.length);
        const findingsOverflow = formatTruncationLine(baseFindingsTotal, shownFindings.length, "findings", "    ");
        if (findingsOverflow) {
            lines.push(findingsOverflow);
        }
        if (report.base.screenshot) {
            lines.push(`    screenshot: ${report.base.screenshot}`);
        }
        if (report.base.screenshotCrop) {
            lines.push(`    crop: ${report.base.screenshotCrop}`);
        }

        const shownStates = report.statesWithNewIssues.slice(0, 6);
        for (const state of shownStates) {
            const countLabel = state.findingsTotal === 1 ? "1 finding" : `${state.findingsTotal} findings`;
            lines.push(`    state "${state.state}": ${state.clickError || countLabel}`);
            const stateFindings = state.findings || [];
            const shownStateFindings = stateFindings.slice(0, 5);
            for (const finding of shownStateFindings) {
                const sourceSuffix = finding.source ? ` (${finding.source})` : "";
                lines.push(`      - [${finding.kind}] ${formatFindingDetail(finding)}${sourceSuffix}`);
            }
            const stateOverflow = formatTruncationLine(stateFindings.length, shownStateFindings.length, "state findings", "      ");
            if (stateOverflow) {
                lines.push(stateOverflow);
            }
            if (state.screenshot) {
                lines.push(`      screenshot: ${state.screenshot}`);
            }
            if (state.screenshotCrop) {
                lines.push(`      crop: ${state.screenshotCrop}`);
            }
        }
        const statesOverflow = formatTruncationLine(report.statesWithNewIssues.length, shownStates.length, "states", "    ");
        if (statesOverflow) {
            lines.push(statesOverflow);
        }

        if (report.deadControls.length > 0) {
            lines.push(`    warnings (no-op clicks): ${report.deadControls.join(", ")}`);
        }

        const shownWarnings = report.base.warnings.slice(0, 10);
        for (const warning of shownWarnings) {
            const detail =
                warning.message ||
                warning.size ||
                (warning.scrollWidth != null ? `${warning.scrollWidth}px > ${warning.clientWidth}px` : "");
            const sourceSuffix = warning.source ? ` (${warning.source})` : "";
            lines.push(`    warning [${warning.kind}]: ${warning.element}${detail ? ` (${detail})` : ""}${sourceSuffix}`);
        }
        const baseWarningsTotal = Math.max(report.base.warningsTotal, report.base.warnings.length);
        const warningsOverflow = formatTruncationLine(baseWarningsTotal, shownWarnings.length, "warnings", "    ");
        if (warningsOverflow) {
            lines.push(warningsOverflow);
        }
    }
    lines.push(...formatProofLines(result.proof, "  "));
    return lines.join("\n") + "\n";
}

function formatProofLines(proof, indent = "") {
    if (!proof) {
        return [];
    }
    const lines = [];
    if (proof.files) {
        if (proof.files.proofSheet) {
            lines.push(`${indent}proof: ${proof.files.proofSheet}`);
        }
        if (proof.files.reviewHtml) {
            lines.push(`${indent}review: ${proof.files.reviewHtml}`);
        }
        if (proof.files.diffPair) {
            const diffSuffix = proof.pixelDiff
                ? proof.pixelDiff.identical
                    ? " (identical)"
                    : ` (${proof.pixelDiff.changedPercent}% changed)`
                : "";
            lines.push(`${indent}diff: ${proof.files.diffPair}${diffSuffix}`);
        }
    }
    if (proof.pixelContrast && typeof proof.pixelContrast === "object") {
        const failures = [];
        for (const [themeKey, samples] of Object.entries(proof.pixelContrast)) {
            if (!Array.isArray(samples)) {
                continue;
            }
            for (const sample of samples) {
                if (sample && sample.passed === false) {
                    const label = sample.text ? `"${sample.text.slice(0, 32)}"` : sample.role || "text";
                    failures.push(`${themeKey} ${sample.role || "target"} ${label} ${sample.contrast}:1 < ${sample.threshold}:1`);
                }
            }
        }
        if (failures.length > 0) {
            const shown = failures.slice(0, 4);
            const overflow = failures.length > shown.length ? `, +${failures.length - shown.length} more` : "";
            lines.push(
                `${indent}warning [pixel-contrast]: ${failures.length} low-contrast target(s) in rendered proof (${shown.join(", ")}${overflow})`
            );
        }
    }
    return lines;
}

function formatLocationLine(item) {
    const parts = [];
    if (item.source && item.selector) {
        parts.push(`${item.source} (${item.selector})`);
    } else if (item.source) {
        parts.push(item.source);
    } else if (item.selector) {
        parts.push(item.selector);
    }
    if (item.box) {
        parts.push(`@ (${item.box.left},${item.box.top} ${item.box.width}x${item.box.height})`);
    }
    return parts.join(" ");
}

function formatShotsLine(overviewPath, cropPath) {
    if (cropPath && overviewPath) {
        return `shots: crop=${cropPath} overview=${overviewPath}`;
    }
    if (overviewPath) {
        return `shots: overview=${overviewPath}`;
    }
    return "";
}

export function formatAgentSummary(result) {
    const durationText = typeof result.durationMs === "number" ? ` | ${(result.durationMs / 1000).toFixed(1)}s` : "";
    const stressText = result.stress ? " | stress=1.5x" : "";
    const lines = [
        `loupe ${result.passed ? "PASS" : "FAIL"} | ${result.url} | ${result.totalFindings} findings, ${result.totalWarnings} warnings${stressText}${durationText}`,
    ];
    if (result.baseline) {
        const diff = result.baseline;
        lines.push(
            `baseline: ${diff.regressed ? "REGRESSED" : "OK"} | new=${diff.newFindingsCount} resolved=${diff.resolvedFindingsCount} unchanged=${diff.unchangedFindingsCount} bloat=${diff.bloatCount} newWarnings=${diff.newWarningsCount}`
        );
        for (const viewportDiff of diff.viewports || []) {
            for (const item of viewportDiff.bloat || []) {
                lines.push(`[${viewportDiff.viewport}] BLOAT ${item.metric}`);
                lines.push(`  issue: ${item.message}`);
                lines.push(`  fix: ${FIX_HINTS["baseline-bloat"]}`);
            }
            for (const item of (viewportDiff.newFindings || []).slice(0, 10)) {
                const statePrefix = item.state ? `STATE("${item.state}") ` : "";
                lines.push(`[${viewportDiff.viewport}] ${statePrefix}NEW ${item.kind}`);
                const where = formatLocationLine(item);
                if (where) {
                    lines.push(`  where: ${where}`);
                }
                lines.push(`  issue: ${formatFindingDetail(item)}`);
                if (FIX_HINTS[item.kind]) {
                    lines.push(`  fix: ${FIX_HINTS[item.kind]}`);
                }
            }
            for (const warning of (viewportDiff.newWarnings || []).slice(0, 6)) {
                const detail =
                    warning.message ||
                    warning.size ||
                    (warning.scrollWidth != null ? `${warning.scrollWidth}px > ${warning.clientWidth}px` : "");
                lines.push(`[${viewportDiff.viewport}] NEW WARNING ${warning.kind}`);
                const where = formatLocationLine(warning);
                if (where) {
                    lines.push(`  where: ${where}`);
                }
                lines.push(`  issue: ${warning.element}${detail ? ` (${detail})` : ""}`);
                if (FIX_HINTS[warning.kind]) {
                    lines.push(`  fix: ${FIX_HINTS[warning.kind]}`);
                }
            }
            if (viewportDiff.unchangedFindingsCount > 0 && viewportDiff.newFindings.length === 0 && viewportDiff.bloat.length === 0) {
                lines.push(`ok: ${viewportDiff.viewport} (${viewportDiff.unchangedFindingsCount} unchanged baseline findings)`);
            }
        }
        return lines.join("\n") + "\n";
    }
    for (const report of result.viewports) {
        const hasIssues =
            report.base.findingsTotal > 0 ||
            report.runtimeErrors.length > 0 ||
            report.statesWithNewIssues.length > 0 ||
            report.base.warningsTotal > 0 ||
            report.deadControls.length > 0;
        if (!hasIssues) {
            lines.push(`ok: ${report.viewport} (${report.base.interactiveCount} interactive)`);
            continue;
        }

        const shownErrors = report.runtimeErrors.slice(0, 5);
        for (const runtimeError of shownErrors) {
            lines.push(`[${report.viewport}] FINDING ${runtimeError.kind}`);
            lines.push(`  issue: ${runtimeError.message || `${runtimeError.status} ${runtimeError.url}`}`);
            if (FIX_HINTS[runtimeError.kind]) {
                lines.push(`  fix: ${FIX_HINTS[runtimeError.kind]}`);
            }
        }
        if (report.runtimeErrors.length > shownErrors.length) {
            lines.push(`  (+${report.runtimeErrors.length - shownErrors.length} more runtime errors; pass --format json for full payload)`);
        }

        const baseShots = formatShotsLine(report.base.screenshot, report.base.screenshotCrop);
        const shownFindings = report.base.findings.slice(0, 10);
        for (const finding of shownFindings) {
            lines.push(`[${report.viewport}] FINDING ${finding.kind}`);
            const where = formatLocationLine(finding);
            if (where) {
                lines.push(`  where: ${where}`);
            }
            lines.push(`  issue: ${formatFindingDetail(finding)}`);
            if (finding.cssRule) {
                lines.push(`  css: ${finding.cssRule}`);
            }
            appendFix(lines, finding);
        }
        if (baseShots && shownFindings.length > 0) {
            lines.push(`  ${baseShots}`);
        }
        const baseFindingsTotal = Math.max(report.base.findingsTotal, report.base.findings.length);
        if (baseFindingsTotal > shownFindings.length) {
            lines.push(`  (+${baseFindingsTotal - shownFindings.length} more findings; pass --format json for full payload)`);
        }

        for (const state of report.statesWithNewIssues.slice(0, 6)) {
            if (state.clickError) {
                lines.push(`[${report.viewport}] STATE("${state.state}") CLICK_ERROR`);
                lines.push(`  issue: ${state.clickError}`);
                continue;
            }
            const stateShots = formatShotsLine(state.screenshot, state.screenshotCrop);
            const stateFindings = state.findings || [];
            for (const finding of stateFindings.slice(0, 5)) {
                lines.push(`[${report.viewport}] STATE("${state.state}") FINDING ${finding.kind}`);
                const where = formatLocationLine(finding);
                if (where) {
                    lines.push(`  where: ${where}`);
                }
                lines.push(`  issue: ${formatFindingDetail(finding)}`);
                appendFix(lines, finding);
            }
            if (stateShots && stateFindings.length > 0) {
                lines.push(`  ${stateShots}`);
            }
        }

        if (report.deadControls.length > 0) {
            lines.push(`[${report.viewport}] WARNING dead-control`);
            lines.push(`  issue: no DOM/state change after clicking: ${report.deadControls.join(", ")}`);
            lines.push(`  fix: Wire click handlers or mark purely decorative elements inert.`);
        }

        const shownWarnings = report.base.warnings.slice(0, 10);
        for (const warning of shownWarnings) {
            const detail =
                warning.message ||
                warning.size ||
                (warning.scrollWidth != null ? `${warning.scrollWidth}px > ${warning.clientWidth}px` : "");
            lines.push(`[${report.viewport}] WARNING ${warning.kind}`);
            const where = formatLocationLine(warning);
            if (where) {
                lines.push(`  where: ${where}`);
            }
            lines.push(`  issue: ${warning.element}${detail ? ` (${detail})` : ""}`);
            if (FIX_HINTS[warning.kind]) {
                lines.push(`  fix: ${FIX_HINTS[warning.kind]}`);
            }
        }
        const baseWarningsTotal = Math.max(report.base.warningsTotal, report.base.warnings.length);
        if (baseWarningsTotal > shownWarnings.length) {
            lines.push(`  (+${baseWarningsTotal - shownWarnings.length} more warnings; pass --format json for full payload)`);
        }
    }
    lines.push(...formatProofLines(result.proof, ""));
    return lines.join("\n") + "\n";
}

export function formatBatchSummary(batchResult) {
    const durationText =
        typeof batchResult.durationMs === "number" ? ` in ${(batchResult.durationMs / 1000).toFixed(1)}s` : "";
    const stressText = batchResult.stress ? " [stress 1.5x]" : "";
    const header = `loupe ${batchResult.passed ? "PASS" : "FAIL"}${stressText} (${batchResult.targets.length} targets, ${batchResult.totalFindings} findings, ${batchResult.totalWarnings} warnings)${durationText}`;
    const baselineLine = batchResult.baseline
        ? [`  baseline: ${batchResult.baseline.regressed ? "REGRESSED" : "OK"} (new=${batchResult.baseline.newFindingsCount}, resolved=${batchResult.baseline.resolvedFindingsCount}, unchanged=${batchResult.baseline.unchangedFindingsCount}, bloat=${batchResult.baseline.bloatCount}, newWarnings=${batchResult.baseline.newWarningsCount})`]
        : [];
    const body = batchResult.targets.map((targetResult) => formatSummary(targetResult).trimEnd());
    return [header, ...baselineLine, ...body].join("\n") + "\n";
}

export function formatAgentBatchSummary(batchResult) {
    const durationText =
        typeof batchResult.durationMs === "number" ? ` | ${(batchResult.durationMs / 1000).toFixed(1)}s` : "";
    const stressText = batchResult.stress ? " | stress=1.5x" : "";
    const header = `loupe ${batchResult.passed ? "PASS" : "FAIL"} | ${batchResult.targets.length} targets | ${batchResult.totalFindings} findings, ${batchResult.totalWarnings} warnings${stressText}${durationText}`;
    const baselineLine = batchResult.baseline
        ? [`baseline: ${batchResult.baseline.regressed ? "REGRESSED" : "OK"} | new=${batchResult.baseline.newFindingsCount} resolved=${batchResult.baseline.resolvedFindingsCount} unchanged=${batchResult.baseline.unchangedFindingsCount} bloat=${batchResult.baseline.bloatCount} newWarnings=${batchResult.baseline.newWarningsCount}`]
        : [];
    const body = batchResult.targets.map((targetResult) => formatAgentSummary(targetResult).trimEnd());
    return [header, ...baselineLine, ...body].join("\n") + "\n";
}

function parseSourceLocation(sourceText) {
    if (!sourceText || typeof sourceText !== "string") {
        return null;
    }
    const match = /^(.+?):(\d+)$/.exec(sourceText.trim());
    if (match) {
        return { file: match[1].replace(/\\/g, "/"), line: Number(match[2]) };
    }
    return { file: sourceText.trim().replace(/\\/g, "/"), line: 1 };
}

function escapeGitHubAnnotation(value) {
    return String(value || "")
        .replace(/%/g, "%25")
        .replace(/\r/g, "%0D")
        .replace(/\n/g, "%0A");
}

function buildGitHubAnnotation(level, kind, message, sourceText) {
    const parsed = parseSourceLocation(sourceText);
    const meta = [];
    if (parsed) {
        meta.push(`file=${parsed.file}`, `line=${parsed.line}`);
    }
    meta.push(`title=loupe [${kind}]`);
    return `::${level} ${meta.join(",")}::${escapeGitHubAnnotation(message)}`;
}

export function formatGitHubSummary(result) {
    const lines = [];
    for (const report of result.viewports || []) {
        for (const runtimeError of report.runtimeErrors || []) {
            const detail = runtimeError.message || `${runtimeError.status} ${runtimeError.url}`;
            lines.push(buildGitHubAnnotation("error", runtimeError.kind, `[${report.viewport}] ${detail}`, ""));
        }
        for (const finding of report.base?.findings || []) {
            lines.push(
                buildGitHubAnnotation("error", finding.kind, `[${report.viewport}] ${formatFindingDetail(finding)}`, finding.source)
            );
        }
        for (const state of report.statesWithNewIssues || []) {
            for (const finding of state.findings || []) {
                lines.push(
                    buildGitHubAnnotation(
                        "error",
                        finding.kind,
                        `[${report.viewport} state "${state.state}"] ${formatFindingDetail(finding)}`,
                        finding.source
                    )
                );
            }
        }
        for (const warning of report.base?.warnings || []) {
            const detail = warning.message || warning.size || warning.element || "";
            lines.push(buildGitHubAnnotation("warning", warning.kind, `[${report.viewport}] ${detail}`, warning.source));
        }
    }
    lines.push(
        `loupe ${result.passed ? "PASS" : "FAIL"} (${result.totalFindings} findings, ${result.totalWarnings} warnings) -> ${result.url}`
    );
    return lines.join("\n") + "\n";
}

export function formatGitHubBatchSummary(batchResult) {
    const lines = (batchResult.targets || []).map((targetResult) => formatGitHubSummary(targetResult).trimEnd());
    lines.push(
        `loupe ${batchResult.passed ? "PASS" : "FAIL"} (${batchResult.targets.length} targets, ${batchResult.totalFindings} findings, ${batchResult.totalWarnings} warnings)`
    );
    return lines.join("\n") + "\n";
}

export function formatSarifReport(resultOrBatch) {
    const targets = Array.isArray(resultOrBatch.targets) ? resultOrBatch.targets : [resultOrBatch];
    const ruleMap = new Map();
    const results = [];

    const ensureRule = (kind, level) => {
        if (!ruleMap.has(kind)) {
            ruleMap.set(kind, {
                id: `loupe/${kind}`,
                shortDescription: { text: `loupe ${kind}` },
                help: { text: FIX_HINTS[kind] || `Resolve the reported loupe ${kind} issue.` },
                defaultConfiguration: { level },
            });
        }
    };

    const pushSarifResult = (kind, level, message, sourceText, targetUrl) => {
        ensureRule(kind, level);
        const entry = {
            ruleId: `loupe/${kind}`,
            level,
            message: { text: message },
        };
        const parsed = parseSourceLocation(sourceText);
        if (parsed) {
            entry.locations = [
                {
                    physicalLocation: {
                        artifactLocation: { uri: parsed.file },
                        region: { startLine: Math.max(1, parsed.line) },
                    },
                },
            ];
        } else if (targetUrl) {
            entry.locations = [
                {
                    physicalLocation: {
                        artifactLocation: { uri: targetUrl },
                    },
                },
            ];
        }
        results.push(entry);
    };

    for (const target of targets) {
        for (const report of target.viewports || []) {
            for (const runtimeError of report.runtimeErrors || []) {
                const detail = runtimeError.message || `${runtimeError.status} ${runtimeError.url}`;
                pushSarifResult(runtimeError.kind, "error", `[${report.viewport}] ${detail}`, "", target.url);
            }
            for (const finding of report.base?.findings || []) {
                const cssExtra = finding.cssRule ? ` (css: ${finding.cssRule})` : "";
                pushSarifResult(
                    finding.kind,
                    "error",
                    `[${report.viewport}] ${formatFindingDetail(finding)}${cssExtra}`,
                    finding.source,
                    target.url
                );
            }
            for (const state of report.statesWithNewIssues || []) {
                for (const finding of state.findings || []) {
                    pushSarifResult(
                        finding.kind,
                        "error",
                        `[${report.viewport} state "${state.state}"] ${formatFindingDetail(finding)}`,
                        finding.source,
                        target.url
                    );
                }
            }
            for (const warning of report.base?.warnings || []) {
                const detail = warning.message || warning.size || warning.element || "";
                pushSarifResult(warning.kind, "warning", `[${report.viewport}] ${detail}`, warning.source, target.url);
            }
        }
    }

    const sarifPayload = {
        $schema: "https://json.schemastore.org/sarif-2.1.0.json",
        version: "2.1.0",
        runs: [
            {
                tool: {
                    driver: {
                        name: "loupe",
                        informationUri: "https://github.com/codepawl/loupe",
                        rules: [...ruleMap.values()],
                    },
                },
                results,
            },
        ],
    };
    return JSON.stringify(sarifPayload, null, 2) + "\n";
}
