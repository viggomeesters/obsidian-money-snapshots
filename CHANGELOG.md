# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.15.0] - 2027-01-02

### Added

- **Savings, expected and real.** The overview puts what your savings should hold next to what they really hold, per month of the year: the start, what the forecast adds, the balance that gives and the real one with the difference. A month goes on from the real balance, or from the expected one as long as there is none, so the table also looks ahead (#73).

## [0.14.0] - 2027-01-02

### Added

- **Does the month add up?** A closed month lays the forecast, the bank and your balances side by side: the balance at the start plus what the bank did has to be the balance at the end. Savings and loans have to fit to the cent; what is left at an investment is its change in value. It stands on the *Bank* tab, with the *Actual* of a month and on the assets and debts dashboard (#71).
- A bank note can say which position an account is (`key`) and what the bank did to other positions (`positions`).

### Changed

- For such a bank note the check on net worth is worked out from the balances you noted, instead of taken from the note.

## [0.13.1] - 2027-01-02

### Fixed

- The buttons at the top of a month stay in the same place when you choose *Spread out* (#69).

## [0.13.0] - 2027-01-02

The app reads as a cash book, after a second test round with simulated users, one of them a 78-year-old who only knows one on paper (#67).

### Added

- **Totals.** What goes out and what is left over, per month and per year: on the overview, above and below the lines of a month, in the comparison with the forecast and side by side. The year has a table with a row per month and its total, and the bank months have a total per year.
- The net worth says how much it grew since the start of the year.
- The year strip says what its two amounts are, and every month shows what is left after everything.

### Changed

- The overview starts with four blocks: *Comes in*, *Goes out*, *Left over* and *Net worth*. What used to be *Costs* there is now *Real costs*, a switch in the year and the month.
- Plainer words: *As paid* (was *Cash flow*), *Spread out* (was *Costs*), *Extras* (was *Can wait*, which stays the name of the label on a line), *Left over* (was *Free after everything*), *Net worth* (was *Wealth*).
- The *Months* tab starts with *As paid*. A tab that is already open keeps the view it has.
- In the year strip both amounts of a closed month are those of the bank, with a check mark by its name.
- The sum of a category leaves out what is set aside without being paid, so the categories add up to what goes out. On *Trends* those amounts stand in a row of their own, and the chart includes living.
- Payments without a budget line are listed by name in the comparison with the forecast.
- A click on a bank month shows it on the tab instead of opening its note, and the *Overview* tab always opens at its start.
- On a phone every tab keeps its name, and the bank months show all three amounts.

### Fixed

- Going from *Actual* back to the forecast returns to the view you had.
- A position that is paid off says so, instead of showing its old balance.

## [0.12.0] - 2027-01-01

Findings of a first test round with simulated users who did not know the app (#65).

### Added

- A month that ends short after living and savings says so in red in the year, also when something is left after fixed costs.
- The actuals of a complete month start with the answer: how much more or less went out than the forecast, and which category went over most.
- While a scenario is open, a bar at the bottom names it, shows what it leaves free and leads back to the forecast.

### Changed

- Plainer words: *Cash flow* for liquidity, *Usual month* for basic, *set aside, not paid* for upkeep and depreciation, and the checks of a bank month as sentences.
- The actual of a month can also be opened under *Costs* and *Usual month*.
- The calculation behind *Free after everything* has the same amounts as the blocks above it, and says how much of them is one-off.
- A new scenario says that it starts with the forecast of the month, a category how much of its sum is set aside, and your own note on a line that it is yours.
- *Save* stays in view in every form.

### Fixed

- On a phone the last row of a screen no longer stays behind the floating bar.
- On a phone the comparison with the forecast shows the difference, with the forecast under the actual.
- Another tab opens at its top instead of partway down.

## [0.11.1] - 2027-01-01

### Changed

- Within a category lines that belong together stand together, in the same order every month: mortgage or rent, energy, water, internet, taxes, insurance, and other types by name. The lists on the overview follow it too, instead of the amount (#63).

## [0.11.0] - 2027-01-01

### Added

- A dashboard on the overview: what comes in and goes out per month, where the money goes over the year, what is coming up in the next six months, and net worth over time (#61).
- Arrows to the month before and after on the *Months* and *Bank* tabs (#61).

### Changed

- Every screen has the same top: the title at the left, and the choices and actions at the right (#61).
- The top of the *Months* tab takes less room: a small switch for liquidity, costs and basic, a lower row of months, and the forecast, actual and scenario on one line (#61).
- A line has one label, its type. The owner, the product and the payment stand next to it as plain text; the leeway and what a payment is for are in the details of the line (#61).
- The checks of a bank month stand on one line (#61).
- Charts keep readable words in a narrow pane (#61).

## [0.10.0] - 2027-01-01

### Added

- *Basic*, a third way to look at the *Months* tab: the usual month, every amount per month and without one-offs (#59).

### Changed

- Under *Costs* a one-off for several months, such as a yearly bonus, stands in its category with its share per month instead of in the block with one-offs (#59).
- Income is one list, without a heading per home (#59).

## [0.9.0] - 2027-01-01

### Added

- One-offs in a block of their own above the categories of a month, income first and then costs. What is left without them stands under the totals, and a mark in the year shows in which months they make a difference (#57).

## [0.8.1] - 2027-01-01

### Changed

- Under *Costs* a line no longer says when it is paid, and every line has its check box. When something is paid stands under *Liquidity* and in the details of the line (#55).

## [0.8.0] - 2027-01-01

### Added

- Two ways to look at the *Months* tab. *Liquidity* is what the bank pays and receives in the month; *Costs* puts every amount in the month it is for. The twelve months, the totals, the lines and the scenarios follow (#53).
- *Is for* under *Edit*, an optional column `Covers` in the note: the months a payment is for, such as the month before, the quarter before or the whole calendar year (#53).

### Changed

- The costs in the overview follow those months too (#53).

### Removed

- The choice between amounts per month, quarter and year, and the line *At the bank in …*: the two buttons take their place (#53).

## [0.7.1] - 2027-01-01

### Changed

- The lines of a category are one list again, without headings per month, quarter or year: every amount is per month already. The label with what is really paid and when stays (#51).

## [0.7.0] - 2027-01-01

### Added

- The amounts of a forecast per month, per quarter or per year (#45).
- The lines of a category are grouped by how often they are paid, and a line that is not monthly says what is paid and when (#47).

### Changed

- The open month shows what each line comes to per month, also when it is paid per quarter or year. What the bank pays in that month stands under the totals when it differs (#45).
- Amounts are plain text and change under *Edit* only. For a forecast it asks from which month the change holds: earlier months keep what they had, and later forecasts follow until one that already had something else or is confirmed (#45).

## [0.6.0] - 2027-01-01

### Added

- The history of a line: click its name, or the label of its type such as *Internet*, for a row per month with who it was with and the amount, one provider after the other (#41).
- Click what is left, the income or the fixed costs of a month for the calculation behind it (#41).
- Lines that are paid per quarter, half-year or year (columns `Every` and `Due`): the bank pays the whole amount in its month, the costs carry an even share every month (#41).
- Optional columns `Provider`, `Owner` and `Account` for a budget line (#41).

### Changed

- The month screen is calmer: one tile to pick a scenario, short lines with coloured labels, and hardly any explanatory sentences. Lines that stopped are folded away per category, and the twelve months no longer count the scenarios (#41).
- *Side by side*, *What changed* and the changes on *Trends* compare amounts per month, so the month a yearly bill falls in is no change (#41).
- If you added columns of your own named *Provider*, *Owner*, *Account*, *Every* or *Due* to a budget, or a Dutch name for them such as *Rekening* or *Ritme*, they are now read as labels. *Every* and *Due* can change the totals; rename them to keep them out (#41).

### Fixed

- A note that only has the category `finance-budget` or `finance-balance`, without a period or a table, is no longer listed as an incomplete snapshot (#41).

## [0.5.0] - 2027-01-01

### Added

- *Overview*, the new first tab: Liquidity, Costs and Wealth as large blocks, a year with its months in rows of three and the sum above them, a month in steps (after fixed costs, after living, free) with what it does to your wealth, and the way down to category and line (#33).
- Optional columns per line: type, leeway (fixed, cancellable, target, deferrable, wealth), source and check date. A line shows whether it is still up to date; what is missing is marked (#33).
- A mortgage or loan can be split into interest and repayment; only the interest is a cost (#33).
- One-off lines count only in the first month of their snapshot and are not copied to another month (#33).
- Upkeep and depreciation count as a cost, and leave the bank only once paid (#33).
- The month as the fixed point: a year of twelve months, January to December, that stay in place, on the overview and on the *Months* tab. Each month holds its forecast, any number of scenarios and, once closed, the actuals from the bank next to them (#35).
- *Make this the forecast* turns a scenario into the forecast of its month (#35).
- A check box per line: it takes part in this month or not (#35).
- A line can belong to a home, a car or a person; its category then shows a sum per one (#35).
- A line can stop from a month. The menu of a line does this, and takes over a new amount, in all later forecasts at once (#35).

### Changed

- What is left after fixed costs is the main amount of a month, for the forecast and the actuals; living and savings come after it (#37). It replaces *Free for living*, which was the amount after fixed costs and savings; the `free` property in a note keeps that older meaning.
- The cockpit opens on the overview. In a narrow pane only the open tab shows its name (#33).
- Budget totals follow a line's labels where it has them; notes without labels keep their totals (#33). If you added columns of your own with a label's name, such as *Type*, *Paid*, *Once*, *Stopped*, *Skipped*, *Interest* or *Repayment*, they are now read as labels and can change the totals; rename them to keep them out.
- A new budget note starts as a forecast (`status: projection`), also for the current month; it was `actual` unless the month was still ahead. Existing notes keep their status (#35).
- *Monthly budget* is now *Months*, with the screens *Month* and *Trends*; a budget projection is called a forecast. The command *New budget snapshot* is now *New forecast* and keeps its hotkey. *Budget and actual* moved from the dashboard to the month itself (#35).
- Larger amounts and text, which follow the text size of Obsidian. Snapshots are listed oldest first, and a month is compared with the month before it (#35).

## [0.4.0] - 2026-12-20

### Changed

- A new snapshot is always a Bubble Vault event package with `type: event` (it was `type: note`) and the category `finance-budget` or `finance-balance` (#25).
- Snapshots are found by their `category` (`finance-budget`, `finance-balance`, `finance-series`); a note without it still counts through its `finance` property.

### Removed

- The setting *Note layout* and plain notes for new snapshots. Existing plain notes are still read; a stored `layout` value is ignored.

## [0.3.0] - 2026-12-20

### Added

- A third tab, *Bank*: one note per closed month of bank exports (`finance: bank`), written by another tool and only read. Per month the three checks as pass or fail, inflow, spending and the other totals, and the net per account; a chart of inflow and spending; a list of months with incomplete ones marked, where a click opens the note (#23).
- *Budget and actual* on the monthly budget dashboard: a bank month next to the budget snapshot that counts in it, per category with budget, actual and difference, and per key when a category is opened (#23).
- The setting *Bank months: folder*.

## [0.2.0] - 2026-12-15

### Added

- Status *scenario*: a what-if that stays out of the timeline and the charts. Add it to *Side by side* to compare it with the snapshot that counts in its month (#9).
- Incomplete snapshots (`partial: true`): some lines noted, not all. They stay out of the timeline; their balances count per position.
- *Per position* on the assets and debts dashboard: the balance of one position over time, from every actual snapshot and from balance notes (`finance: series`), a note per position with a table of dates and balances.
- The snapshots screen sorts snapshots into timeline, scenarios and incomplete.
- *Estimate per month* on the assets and debts dashboard: net worth per month from the last known balance of every position, for the months in which enough is known (#11).

### Changed

- The charts show the whole history instead of the latest part.
- Between two snapshots a budget counts for at most a year; the chart shows a gap after that instead of an old budget carried for years (#13).

## [0.1.0] - 2026-12-14

### Added

- A cockpit with two tabs, *Monthly budget* and *Assets and debts*, each with a dashboard and a snapshots screen (#1).
- Snapshots as plain notes: a `finance` property, a month or date, a status (actual or projection) and a table of lines. A budget snapshot counts until the next one starts.
- Dashboard: key figures with the change since the previous snapshot, a chart per month or over time, snapshots side by side with drill-down per category, and what changed from one snapshot to the next.
- Snapshots screen: edit amounts in place, add, change and remove lines, rename a snapshot, and start a new one as a copy.
- Totals as properties of each snapshot note, for Bases and search.
- Bubble Vault: in a vault with a profile a new snapshot is an event package with the event properties, navigation and owner block.
- Settings: folders, note layout, currency and your own budget categories with their role.
