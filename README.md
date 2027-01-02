# Money Snapshots

![Money Snapshots: your money, one moment at a time. See what your month costs, what you own and owe, and how both change. Next to it the budget dashboard with key figures and a chart per month.](docs/images/hero.png)

**[Get started](#get-started)** · a plugin for [Obsidian](https://obsidian.md) · early version, in the [community catalog](https://community.obsidian.md/plugins/money-snapshots)

## See it

![The year on the overview: the sum above, and the months in rows of three with what is left after fixed costs; one month ends below zero](docs/images/overview-year.png)

*See the year in rows of three months, and which month falls short.*

<table>
<tr>
<td><img src="docs/images/overview-month.png" alt="A month in steps: income, fixed costs, living, extras and savings, with what is left after each"></td>
<td><img src="docs/images/overview-line.png" alt="One line, the mortgage: its amount, source, check date, and its interest and repayment"></td>
</tr>
<tr>
<td><em>Follow a month down to what is free.</em></td>
<td><em>Know where an amount comes from and whether it still holds.</em></td>
</tr>
</table>

![Snapshots side by side with a scenario as the last column and the Children category opened, with the change from one snapshot to the next under each amount](docs/images/side-by-side.png)

*Put snapshots side by side, add a what-if scenario and open a category to see which line moved.*

<table>
<tr>
<td><img src="docs/images/budget-snapshot.png" alt="February 2027: the year as twelve months, the forecast with a scenario next to it, and the lines with a check box and an amount each"></td>
<td><img src="docs/images/balance-dashboard.png" alt="The assets and debts dashboard: net worth, assets and debts with a line chart over time"></td>
</tr>
<tr>
<td><em>Open a month, switch a line off or change an amount from that month on.</em></td>
<td><em>Follow what you own and owe over time.</em></td>
</tr>
</table>

![The history of internet: a line in the chart per provider, and below it a row per month with the provider and the amount](docs/images/history.png)

*Click a line for its history: every provider, employer or insurer you had, and what it was each time.*

![The balance of the mortgage over time on the assets and debts dashboard, with a chip per position](docs/images/per-position.png)

*Follow one account or loan through every balance you ever noted.*

![The actuals of one month: per category the forecast, the actual amount and the difference, with one category opened per line](docs/images/budget-actual.png)

*Once the month is closed, see where it differed from the forecast, down to the line.*

All figures in the screenshots are invented.

## Who it is for

You want to know where you stand, not to log every purchase. Twice a year you open a spreadsheet, type in the rent, the insurance and the savings again, and lose the old version. When something big is coming, a new job, a move, a child, you want to see what it does to the month before it happens.

The *Overview* tab reads as a cash book: what comes in, what goes out and what is left over, this year and this month, with your net worth next to it. Under it Money Snapshots keeps two things, each on its own tab: your *Months* (what each month brings in and costs) and your *Assets and debts* (what you own and owe). A snapshot is the whole picture at one moment, with a name such as *After the summer* or *Second child*.

- **You see what is left, in steps.** After fixed costs, after living, and free; next to it what the month really costs, and what it adds to what you own.
- **You see where the money goes.** Income, fixed costs, savings and what is left for living, per month, with a list of what changed since the previous snapshot.
- **You can plan ahead.** Every month has a forecast, with as many scenarios next to it as you like. Switch a line off for one month, compare, and make the scenario you choose the forecast.
- **You see each month in three ways.** *As paid* is what the bank really pays and receives; *Usual month* is the usual month without one-offs; *Spread out* puts every amount in the month it is for, so a yearly bill or a late first payment does not make one month look bad.
- **You do it once per change.** A snapshot counts until the next one starts, and a new one begins as a copy of the last, so you only change what differs.
- **It stays yours.** Every snapshot is an ordinary note with a table. You can read and edit it without this plugin, and nothing leaves your vault.

The last tab, *Bank*, shows what really happened: one note per closed month of bank exports, made by a tool of your own, with its checks, inflow and spending. On the *Months* tab it stands next to the forecast of its month, per category. Money Snapshots imports nothing itself and is a record-keeping tool; it gives no financial advice.

## Get started

Money Snapshots is in Obsidian's [community catalog](https://community.obsidian.md/plugins/money-snapshots), so you install it from inside Obsidian and updates arrive there too:

1. Open Settings → Community plugins, turn on community plugins if they are off, and choose **Browse**. Search for **Money Snapshots** and choose **Install**, then **Enable**.
2. Click the wallet in the ribbon, or run **Money Snapshots: Open cockpit**.
3. Pick *Months* and click **New forecast**, or *Assets and debts* and click **New snapshot**: choose the month (or the date, for assets and debts), give it a name and add your lines.

To install by hand instead of from the catalog, download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/viggomeesters/obsidian-money-snapshots/releases/latest), copy them to `.obsidian/plugins/money-snapshots/` in your vault and enable the plugin under Settings → Community plugins.

Next time, make a new snapshot from the last one and change what differs.

## Under the hood

A snapshot is one Markdown note with a `finance` property and a table of lines; the plugin finds these notes wherever they live and writes only the rows you change and the totals. The table is the truth, so you can edit it by hand.

- [Overview](docs/overview.md): in and out, real costs and net worth, how they fit together, and labels per line.
- [Snapshot notes](docs/snapshot-notes.md): the properties, the table and how the sums work, with an example note.
- [Bank months](docs/bank-months.md): the note a monthly bank export writes, the bank tab and the actuals next to the forecast.
- [Settings](docs/settings.md): folders, currency and your own budget categories.
- [With Bubble Vault](docs/bubble-vault.md): snapshots as event packages in a dossier.
- [Development](docs/development.md): build, check and where the code lives.
- [Screenshots](docs/screenshots.md): how the pictures on this page are made.

## Status and privacy

The latest release is 0.13.0. See the [changelog](CHANGELOG.md). Tested on desktop (Linux), not yet on mobile.

Money Snapshots reads the notes in your vault with a snapshot category (`finance-budget`, `finance-balance`, `finance-series`) or a `finance` property (bank months only ever read), and to find them it goes through the list of your Markdown notes. It makes new snapshot notes in the folders you chose and changes a snapshot note, wherever it lives, only when you edit it in the cockpit, through Obsidian's own file API. It also reads `.bubble-vault/profile.toml` when the vault has one, looks through the file list for the vault's status view, and on desktop puts a Finder link with the vault's folder on your disk in a new snapshot note, as other Bubble Vault events have (a profile setting can turn it off). It makes no network requests, collects nothing and has no telemetry.

[Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [MIT license](LICENSE)
