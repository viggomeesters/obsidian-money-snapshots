# Agent notes

- Obsidian plugin in TypeScript, bundled with esbuild into `main.js` (not tracked).
- The one check: `./scripts/check.sh` (shared `check-obsidian.sh`: manifest, versions, build, `node --test`, official lint). The pre-push hook runs it too.
- Domain rules live in `src/model.ts`, `src/flows.ts`, `src/bank.ts`, `src/events.ts` and `src/config.ts`, free of Obsidian, and are tested in `test/`. A snapshot is one note with a `finance` property (`budget` or `balance`); its table of lines is the truth and the totals in the properties are derived from it. Amounts are whole cents in code and plain numbers such as `1911.97` in a note.
- Only actual and projected, complete snapshots form the timeline (`timeline()`); a `status: scenario` or `partial: true` snapshot stays out of it. A `finance: series` note holds dated balances of one position and is read only. A `finance: bank` note is one closed month of bank exports, written by another tool and read only (`src/bank.ts`, contract in `docs/bank-months.md`): only its table with the header `| Line | Category | Amount | Note | Key |` is read.
- The label columns (For, Type, Leeway, Source, Checked, Stopped, Skipped, Once, Paid, Interest, Repayment) are optional: a note without them stays byte for byte, a write adds a column only when a line fills it, and a missing label is shown. `stepOf()` decides where a line counts and `linesIn()` in which months (one-off, stopped); `budgetTotals()` and the overview (`src/flows.ts`, `docs/overview.md`) both follow it, and `test/flows.test.ts` holds how liquidity, costs and wealth reconcile.
- The month is the fixed point of the budget: `forecastsOf()` gives the forecast that counts in it and the others made for it, a bank month with the same `period` is its actual. `linesOf()` are the lines a month shows, `linesIn()` those that count (`takesPart()`). On screen a budget's `projection` is a *forecast* and `actual` a *confirmed* one; *Actual* only ever means the bank.
- A write replaces only the table and the total properties; the rest of the note stays byte for byte. The Activity section stays the last section of a note.
- In a vault with a Bubble Vault profile a new snapshot is an event package; the name is then the note's title, never a `name` property (Bubble Vault flags a `name` that repeats the title).
- The README is the landing page (hero, screenshots, who it is for, get started); technical depth lives in `docs/`, one subject per file. Screenshots come from `scripts/screenshots.mjs`, the hero from `scripts/hero.mjs` (`docs/screenshots.md`).
- No network access, no telemetry.
- Never commit real financial data: tests, screenshots and examples use an invented household.
- UI text in English, sentence case. Colours come from the theme (`--color-*`, `--text-*`), never fixed values.
- Work goes Issue → branch → pull request with a green check → merge. Releases follow `RELEASING.md`.
- GitHub Actions is unavailable on this account, so there are no workflows. CI: push the branch and run `./scripts/ci-local.sh`, which reports the status `ci/local`. Releases: `./scripts/release-local.sh <version>`, only on the maintainer's instruction.
