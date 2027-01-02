# Development

```bash
npm ci
./scripts/check.sh
```

`scripts/check.sh` is the one check: manifest and version rules, the build, the tests and the official Obsidian lint. [CONTRIBUTING.md](../CONTRIBUTING.md) says how a change gets in, [RELEASING.md](../RELEASING.md) how a release is made.

## Where things live

| File | Holds |
| --- | --- |
| `src/model.ts` | The rules, free of Obsidian: reading and writing the table, amounts, totals, series and differences. |
| `src/history.ts` | What was paid for one type of line over the years, by provider, person and home; free of Obsidian. |
| `src/flows.ts` | The three perspectives, free of Obsidian: what a line does to liquidity (*In and out* and *As paid* on screen), costs and wealth, per month and per year, and what is missing or out of date. |
| `src/events.ts` | Paths and headers of new snapshot notes, as Bubble Vault events. |
| `src/config.ts` | Settings and their defaults. |
| `src/main.ts` | The plugin: the index of snapshots, watching the vault, and the queue every write goes through. |
| `src/overview.ts` | The overview: start, year, month and the way down to one line. |
| `src/view.ts`, `src/charts.ts`, `src/modals.ts`, `src/settings.ts` | The cockpit, its charts, the dialogs and the settings tab. |
| `test/` | Tests of the rule files, with an invented household. |

Amounts are whole cents in code and plain numbers such as `1911.97` in a note. The table in a note is the truth; the totals in its properties are derived from it.

## Try it in a vault

Build, then copy `main.js`, `manifest.json` and `styles.css` to `.obsidian/plugins/money-snapshots/` in a test vault and enable the plugin. [screenshots.md](screenshots.md) fills an empty vault with an invented household.
