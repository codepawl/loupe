# Benchmarks

## 0.7.0

The Windows and macOS runs of `node bench/run-bench.mjs` matched 177 expected finding and warning kinds across 157 broken cases. None of the 152 clean cases failed. Both runs reported three mobile font warnings for 14 px fields in `accessible-form`.

The suite adds 16 pairs of layouts at six viewport sizes. Each pair changes one condition. The 96 extra cases per side share templates. The score measures expected rule kinds per case, not every affected element or accuracy across arbitrary websites.

### Incremental CSS checks on Windows

The [incremental benchmark](bench/rust/README.md#check-incremental-css-edits) compares static lists of 10,000 elements after each CSS change and reversal. It checks findings, warnings, pass status and viewport reports against a full audit. All 180 comparisons matched. A separate global change forced a full scan on each list.

| List | Comparisons | Scan median | Edit plus scan median | Edit plus scan p95 | Full median |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mixed | 60 | 11.03 ms | 11.97 ms | 16.17 ms | 386.97 ms |
| Text | 54 | 10.16 ms | 11.32 ms | 15.00 ms | 371.60 ms |
| Dense | 66 | 12.54 ms | 13.44 ms | 19.16 ms | 446.84 ms |
| Combined | 180 | 11.44 ms | 12.37 ms | 17.04 ms | 398.47 ms |

The edit and scan finished under 20 ms in 174 of 180 runs. The slowest took 33.74 ms. For edits alone, excluding reversals, p95 was 20.37 ms. The initial sessions took 546 to 624 ms. These timings exclude page load.

### React interactions on Windows

The [React benchmark scripts](bench/rust/README.md) time `session.scan()` in Chrome. Timings include browser communication and DOM reads. They exclude setup, the user action, settling time and the reference audit.

| Scenario | Scans | Full rescans | Median | p95 | Under 20 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nested editor, 10,000 elements | 48 | 0 | 11.67 ms | 22.57 ms | 45 |
| Local edits, animations and dialogs, 10,000 elements | 22 | 0 | 9.46 ms | 12.62 ms | 21 |
| Four live apps, all actions | 50 | 14 | 31.99 ms | 94.71 ms | 19 |
| Same live run, incremental scans only | 36 | 0 | 18.97 ms | 62.19 ms | 19 |

The nested editor ran three rounds. Its reference full scan took 368.14 ms at the median. Two additional global list resizes both triggered full scans.

The live run covered TodoMVC, HN Search, React Hook Form and React Select twice. It included keyboard navigation in React Select and an injected transparent overlay on TodoMVC. All 50 reports matched the full audit. The comparison checks consistency. It cannot establish how many real defects both scans missed.

### Icon checks

Run `node bench/measure-icons.mjs` with Chrome installed. The script times only the SVG detector after context creation. Each inspection samples up to 40 visible icons. With 120 simple icons the median was 0.8 ms. With 1,000 icons it was 1.1 ms. Deep screenshot checks cost extra.

## 0.6.0

On Windows 11, `node bench/run-bench.mjs` at `f9d27ef` found all 81 expected issues across 61 broken fixtures. The 56 clean fixtures produced no failing findings. Three warnings came from `accessible-form`. Median latency was 296 ms and p95 was 659 ms.

The [Linux release run](https://github.com/codepawl/loupe/actions/runs/52131888982) also caught all 81 issues. It flagged the clean `data-table-scrollable` fixture for `cramped-spacing`, giving 98.4% precision. It reported three warnings on clean fixtures. Median latency was 286 ms and p95 was 712 ms.

### CSS edits on a static list

The demo used Chrome 159 with 10,000 elements under `body`. Changing one button's left margin from `0px` to `-42px` made two buttons overlap by 30 pixels. Restoring the margin left a 12-pixel gap.

| Scan after the fix | Median of seven runs |
| --- | ---: |
| Full audit | 332.57 ms |
| Incremental audit | 9.46 ms |

The initial session setup took 510 ms. Each timer started after the CSS write and included browser communication and DOM reads. The full audit repeated the same edit. Findings and warnings matched on all seven regressions and seven fixes.

The incremental scan inspected 25 elements after the fix and reused baseline focus and pixel checks. These results apply to this static list. The [comparison script](bench/rust/README.md#check-incremental-css-edits) tests other list layouts and includes the edit in its incremental timer.

## Historical results for 0.5.0

The remaining results use local headless Chromium on Windows 11 at `7d15aec`.

## `loupe-bench` quality gate

`bench/run-bench.mjs` probes `49` clean fixtures and `54` broken fixtures covering layout, spacing, optical geometry, UX idioms, visual contrast, CDP audits, focus handling, and crawl interactions. The gate exits `1` if precision drops below `95%` or recall drops below `100%`.

| Metric | Value | Gate |
| --- | ---: | ---: |
| Precision | `100.0%` | `>= 95.0%` |
| Clean false-positive rate | `0.0%` (`0 / 49`) | `<= 5.0%` |
| Clean warnings | `0` | tracked |
| Recall | `73 / 73` (`100.0%`) | `100.0%` |
| Latency `p50` | `248ms` | tracked |
| Latency `p95` | `501ms` | tracked |

## Live site audits

Verified with `--preset responsive` (`desktop-lg`, `desktop-xl`, `tablet`, `mobile`, `reflow`, 5 viewports per site) on production CodePawl domains.

| Target | Result | Duration |
| --- | --- | ---: |
| `https://codepawl.com` | `PASS` (`0` findings, `0` warnings) | `5.1s` |
| `https://an.codepawl.com` | `PASS` (`0` findings, `0` warnings) | `5.7s` |
| `https://crucible.codepawl.com` | `PASS` (`0` findings, `0` warnings) | `6.8s` |
| Batch total (`3` targets, shared browser) | `PASS` (`0` findings, `0` warnings) | `18.0s` |

A separate desktop false-positive check ran across 6 live sites: `codepawl.com`, `an.codepawl.com`, `crucible.codepawl.com`, `tailwindcss.com`, `vite.dev`, and `github.com/codepawl/loupe`. All 5 new `v0.5.0` detectors (`gestalt-proximity-violation`, `non-concentric-radius`, `orphan-radio-input`, `destructive-cta-adjacent`, and `double-leading-icon`) reported `0` false positives.

## Test suite verification (`v0.5.0`)

| Environment | `tsc --noEmit` | `npm test` | Duration |
| --- | --- | --- | ---: |
| Windows 11 (local) | `0` errors | `96 / 96` passed | `32.85s` |
| macOS (remote) | `0` errors | `96 / 96` passed | `36.0s` |
| GitHub Actions CI (`51926397253`) | `0` errors | passed | `1m33s` |

## Reproduce locally

1. Install dependencies from the repository root.

   ```sh
   pnpm install
   ```

   `pnpm` installs `playwright-core` and dev dependencies.

2. Run the typecheck and full test suite.

   ```sh
   pnpm run typecheck
   pnpm test
   ```

   `tsc --noEmit` prints zero errors and all `96` tests pass.

3. Run `loupe-bench`.

   ```sh
   pnpm run bench
   ```

   It runs all `49` clean and `54` broken fixtures and prints the precision, recall, and latency summary line.
