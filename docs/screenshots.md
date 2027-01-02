# Screenshots

![The budget dashboard: key figures for this month and a chart of fixed costs per month by category](images/budget-dashboard.png)

Every picture in the README comes from the running plugin in an empty test vault, filled by a script with an invented household (Robin and Sam). Regenerate them after a visible change.

| File | Shows |
| --- | --- |
| `images/overview-start.png` | The start of the overview. |
| `images/overview-year.png` | In and out in 2027, with a month that is short. |
| `images/overview-month.png` | February 2027 in steps. |
| `images/overview-costs.png` | March 2027 by its costs. |
| `images/overview-line.png` | One line: the mortgage. |
| `images/budget-dashboard.png` | The trends on the *Months* tab. |
| `images/side-by-side.png` | Snapshots side by side with a scenario added, and the Children category opened. |
| `images/budget-snapshot.png` | February 2027 with its forecast, a scenario and its lines. |
| `images/calculation.png` | What is left in February 2027, as a short calculation. |
| `images/history.png` | The history of the internet lines, month by month. |
| `images/balance-dashboard.png` | The assets and debts dashboard. |
| `images/per-position.png` | The balance of one position over time, here the mortgage. |
| `images/estimate.png` | The estimate of net worth per month. |
| `images/bank-dashboard.png` | The bank tab for an incomplete month. |
| `images/bank-months.png` | Inflow and spending per month and the list of months. |
| `images/adds-up.png` | November next to the balances of 1 November and 1 December. |
| `images/budget-actual.png` | The actuals of November next to the forecast, with Utilities opened. |
| `images/hero.png` | The hero at the top of the README, made from `images/hero.html`. |
| `../assets/social-preview.png` | The same picture, for the repository's social preview. |

## 1. A test vault

```bash
npm ci && npm run build
mkdir -p ~/money-snapshots-demo/.obsidian/plugins/money-snapshots
cp main.js manifest.json styles.css ~/money-snapshots-demo/.obsidian/plugins/money-snapshots/
```

Quit Obsidian (a running one ignores the flag), then start it with a debugging port, open `~/money-snapshots-demo` as the only vault and enable Money Snapshots under Settings → Community plugins. Use the default dark theme.

```bash
obsidian --remote-debugging-port=9333
```

On Linux `--ozone-platform=headless --user-data-dir=<empty folder>` runs a second Obsidian without a window, next to the one you use.

While it runs, any program on your computer can drive this Obsidian through that port. Open no other vault in it, and quit it when you are done.

## 2. The screenshots

```bash
node scripts/screenshots.mjs --vault money-snapshots-demo
```

The script makes the household in the folder `Demo household` (six budget snapshots and a scenario, four for assets and debts and an incomplete one, balance notes for the mortgage and the home, and six bank months from July to December 2026, the last one incomplete), sets the window to 1180 × 860 at double density and writes the pictures to `docs/images/`. It needs Node 22.18 or later and no packages. It works only in the vault you name, refuses a vault with notes of its own, and on a second run uses the household that is there. It sets the plugin's folders, currency in that test vault. The start of the overview and the *This month* block follow today's date, so a run in a later month shows other figures there.

## 3. The hero

```bash
node scripts/hero.mjs
```

This renders `docs/images/hero.html` (1280 × 640 at double density, with the budget dashboard in it) with Chrome or Chromium; set `CHROME` to its path when it is not on `PATH`. It uses the system's own font, so the letters differ a little per computer. Change the words in the HTML file, never in the picture. Upload `assets/social-preview.png` by hand under the repository's Settings → General → Social preview.
