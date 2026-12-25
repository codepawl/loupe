# Benchmarks

All numbers below ran on release `v0.4.0` (commit `1703885`) using local headless Chromium on Windows 11.

## `loupe-bench` quality gate

`bench/run-bench.mjs` probes `41` clean fixtures and `48` broken fixtures covering layout, spacing, visual contrast, CDP audits, focus handling, and crawl interactions. The gate exits `1` if precision drops below `95%` or recall drops below `100%`.

| Metric | Value | Gate |
| --- | ---: | ---: |
| Precision | `100.0%` | `>= 95.0%` |
| Clean false-positive rate | `0.0%` (`0 / 41`) | `<= 5.0%` |
| Clean warnings | `0` | tracked |
| Recall | `67 / 67` (`100.0%`) | `100.0%` |
| Latency `p50` | `248ms` | tracked |
| Latency `p95` | `483ms` | tracked |

## Live site audits

Verified with `--preset responsive` (`desktop-lg`, `desktop-xl`, `tablet`, `mobile`, `reflow`, 5 viewports per site) on production CodePawl domains.

| Target | Result | Duration |
| --- | --- | ---: |
| `https://codepawl.com` | `PASS` (`0` findings, `0` warnings) | `4.9s` |
| `https://an.codepawl.com` | `PASS` (`0` findings, `0` warnings) | `5.3s` |
| `https://crucible.codepawl.com` | `PASS` (`0` findings, `0` warnings) | `6.2s` |
| Batch total (`3` targets, shared browser) | `PASS` (`0` findings, `0` warnings) | `16.8s` |
| `codepawl.com --sweep` (`6` `@media` widths: `425, 520, 600, 639, 720, 820`) | `PASS` (`0` findings, `0` warnings) | `5.7s` |

## Test suite verification (`v0.4.0`)

| Environment | `tsc --noEmit` | `npm test` | Duration |
| --- | --- | --- | ---: |
| Windows 11 (local) | `0` errors | `89 / 89` passed | `31.36s` |
| macOS (remote) | `0` errors | `89 / 89` passed | `34.21s` |
| GitHub Actions CI (`51817400035`) | `0` errors | passed | `1m57s` |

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

   `tsc --noEmit` prints zero errors and all `89` tests pass.

3. Run `loupe-bench`.

   ```sh
   pnpm run bench
   ```

   It runs all `41` clean and `48` broken fixtures and prints the precision, recall, and latency summary line.
