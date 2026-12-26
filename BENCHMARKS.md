# Benchmarks

All numbers below ran on release `v0.5.0` (commit `7d15aec`) using local headless Chromium on Windows 11.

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
