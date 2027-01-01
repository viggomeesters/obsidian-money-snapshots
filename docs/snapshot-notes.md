# Snapshot notes

A snapshot is one note. This is a budget snapshot, with five of its lines (the totals in the properties are those of the whole household):

```markdown
---
finance: budget
period: 2027-02
status: projection
income: 5840
expenses: 2575.83
savings: 500
free: 2764.17
---

# Second child

| Line | Category | Amount | Note | Key |
| --- | --- | ---: | --- | --- |
| Salary Robin | Income | 3350.00 |  | salary-robin |
| Mortgage | Housing | 1240.00 |  | mortgage |
| Daycare | Children | 310.00 | two days, after allowance | daycare |
| Index fund | Savings | 250.00 |  | index-fund |
| Groceries and fun | Living | 1500.00 |  | groceries-and-fun |
```

| Property | Meaning |
| --- | --- |
| `finance` | `budget` or `balance`. A note with this property is a snapshot, wherever it lives. |
| `period` | Budget: the first month it counts for, as `YYYY-MM`. |
| `date` | Assets and debts: the day the balances were read, as `YYYY-MM-DD`. |
| `status` | `actual` (the default), `projection` or `scenario`. A projection is what you expect and counts in the timeline; for a budget it is called *Forecast* on the screen, and `actual` *Forecast, confirmed*. A scenario is a what-if: it stays out of the timeline and the charts, and you put it next to the timeline under *Side by side*. |
| `partial` | `true` for an incomplete snapshot: you noted some lines, not all. Its totals would mislead, so it stays out of the timeline. Its balances still count in the trend per position. |
| `name` | Optional. Without it the name is the note's first heading, else the file name. |
| `income`, `expenses`, `savings`, `free` | Written by the plugin from the table, for Bases and search. For assets and debts: `assets`, `debts`, `net_worth`. |

## The table

The first table with an amount column holds the lines. You can edit it by hand.

| Column | Meaning |
| --- | --- |
| `Line` or `Position` | The name you see. |
| `Category` | Budget: which category it belongs to. Its role (income, expense, savings, living) comes from the settings. |
| `Type`, `Group`, `Owner` | Assets and debts: `asset` or `debt`, a group such as *Savings* or *Home*, and whose it is. A debt is a positive amount. |
| `Amount` | Per month for a budget, or one payment when the line has `Every`; the balance for assets and debts. Stored as `1911.97`; `1.911,97` and `€ 1,911.97` are read too. |
| `Note` | Free text. |
| `Key` | Keeps a line the same line across snapshots, so its trend survives a new name. Made for you; leave it as it is. |

### Labels

These columns are optional. The plugin adds one to a note only when you fill it in; without them a note reads as before, and the [overview](overview.md) marks what is missing.

| Column | Dutch | Meaning |
| --- | --- | --- |
| `Type` | `Soort` | Budget: what sort of line it is within its category, in your own words: salary, internet, health insurance. Lines with the same type share one [history](overview.md#history). A few words do something: `Upkeep` or `Maintenance` (`Onderhoud`) and `Depreciation` (`Afschrijving`) are a cost that leaves the bank only once paid; `Mortgage` or `Loan` (`Hypotheek`, `Lening`) asks for a split. |
| `Provider` | `Aanbieder`, `Leverancier` | Budget: who is paid or who pays, such as an energy company or an employer. It stands first on the line. |
| `Owner` | `Eigenaar` | Budget: the person a line is for. |
| `Account` | `Rekening` | Budget: the bank account it goes through. Shown in the details of a line. |
| `Every` | `Ritme`, `Frequentie` | Budget: `quarter` (`kwartaal`), `half-year` (`halfjaar`) or `year` (`jaar`) for a line that is not paid every month. The amount is then that of one payment. |
| `Due` | `Betaald in` | Budget: the months it is paid in, such as `1, 4, 7, 10` or `April`. One month is enough; the others follow from `Every`. Without it every month pays its share. |
| `Covers` | `Geldt voor` | Budget: the months a payment is for, when that is not the month it is paid in: `previous month` (`vorige maand`), `next month` (`volgende maand`), `previous quarter` (`vorig kwartaal`), `year` (`kalenderjaar`), or months of your own such as `2027-01` or `2027-01 to 2027-06`. With days, `2027-01-15 to 2027-02-28`, a month counts for the days it has. See [cash flow and costs](overview.md#cash-flow-costs-and-usual-month). |
| `Leeway` | `Speelruimte` | Budget: what you can do about it. `fixed` (`ligt vast`), `cancellable` (`opzegbaar`), `target` (`richtbedrag`), `deferrable` (`uitstelbaar`) or `wealth` (`vermogen`). |
| `Source` | `Bron`, `Herkomst` | Where the amount comes from. `[[Notes]]` and web addresses become links. |
| `Checked` | `Gecontroleerd` | The day you last saw that it is right: `2026-12-31` or `31-12-2026`. |
| `For` | `Woning`, `Huis`, `Voor` | Budget: the home, car or person a line belongs to. As soon as one line of a category has it, the category shows a sum per home. |
| `Stopped` | `Gestopt` | Budget: the first month the line no longer counts, such as `2027-02`. It stays in the note, struck through on the screen. |
| `Skipped` | `Overgeslagen` | Budget: single months the line takes no part in, such as `2027-02, 2027-06`. The check box in front of a line writes this. |
| `Once` | `Eenmalig` | Budget: `yes` (`ja`) for a line that counts only in the first month of the snapshot. |
| `Paid` | `Betaald` | Budget, upkeep and depreciation only: `yes` (`ja`) when the money really leaves the bank. |
| `Interest`, `Repayment` | `Rente`, `Aflossing` | Budget: the two parts of a mortgage or loan payment. One of them is enough. |

For assets and debts only `Source` and `Checked` are read; `Type` is asset or debt there.

```markdown
| Line | Category | Amount | Note | Key | Type | Leeway | Source | Checked | Once | Interest |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- | --- | ---: |
| Mortgage | Housing | 1240.00 |  | mortgage | Mortgage | fixed | [[Mortgage offer]] | 2026-12-01 |  | 720.00 |
| Bonus Robin | Income | 1200.00 |  | bonus-robin | Bonus |  | Letter from work | 2026-12-10 | yes |  |
```

Columns of your own are kept. A line without a readable amount counts as 0 and is listed at the top of the snapshot.

## How the sums work

- **Income**: lines in a category with the role *income*.
- **Fixed costs**: lines in a category with the role *expense*, and in any category the settings do not name.
- **Savings**: what you set aside before living.
- A line's own labels go first: the leeway `target` moves a cost to living, `wealth` moves it to savings (a split payment with interest stays with the costs), `deferrable` sets it apart as something that can wait, and upkeep or depreciation that was not paid stays out. The properties of a note know four sums: `income`, `expenses` (the fixed costs plus what can wait), `savings`, and `free` (income minus those two, before living). They are those of the snapshot's first month, one-off lines included and lines that stopped or skip that month left out.
- **Left after fixed costs**: income minus the fixed costs, the main amount of a month. Living, what can wait and savings are not taken off yet.
- **Free after everything**: what is left after those as well.
- **Net worth**: assets minus debts.

A budget snapshot counts until the next one starts. When the next one is more than a year later, it counts for a year and the chart shows a gap after that; your latest snapshot keeps counting until today.

When two budget snapshots start in the same month, the confirmed one (`actual`) counts over the forecast.

## Balance notes

Have you noted the balance of one account or loan many times, without the rest? Keep those in one note per position: a balance note. Its balances show up under *Per position* on the assets and debts dashboard, together with those from your snapshots.

```markdown
---
finance: series
key: mortgage
type: debt
group: Home
owner: Both
---

# Mortgage

| Date | Amount | Note |
| --- | ---: | --- |
| 2024-06-30 | 309200.00 | annual statement |
| 2024-07 | 308810.00 |  |
```

| Property | Meaning |
| --- | --- |
| `key` | The key of the position, the same as in the `Key` column of your snapshots, so both end up in one trend. Without it the note's name is used. |
| `type`, `group`, `owner` | As in a snapshot's table. A position that is also in a snapshot takes these from the latest snapshot. |

A date is a day (`2024-06-30`) or a month (`2024-07`, read as its last day). When a snapshot and a balance note give a balance for the same day, the snapshot counts. A row without a readable date or amount is left out and named under the chart. The plugin only reads balance notes; you write them by hand or with a script.

## The estimate per month

Your snapshots give net worth on the days you took stock. Between them the dashboard estimates it per month, once you have balance notes or incomplete snapshots: it sums the last known balance of every position.

- A balance counts for two years after it was noted.
- A position that a later complete snapshot no longer lists stops at that snapshot, until you note it again.
- A month is left out, and the line broken there, when too little is known: the positions known must cover at least three quarters of the assets, and of the debts, of the nearest complete snapshot.

The estimate is as good as what you noted. Two positions that hold the same money under two keys count twice.

## What a write changes

When you change something in the cockpit, the plugin rewrites the rows you changed and the totals in the properties. Rows and cells you did not touch keep their text, including rows without a name (a subtotal of your own) and an amount written as `1.250,00`. A column the plugin needs and the note lacks, such as `Key`, is added at the end, and a snapshot note without a table gets one. Editing a snapshot's name, month or date and status changes its title (or its `name` property) and those properties. Everything else in the note stays as it is.

## What is listed as a problem

A snapshot shows at its top what could not be read: a note without a table of lines, a line without a readable amount (it counts as 0), two lines with the same key, a type that is neither asset nor debt (it counts as an asset), a `period` or `date` that is no month or date, a leeway or check date the plugin does not know, and interest and repayment that do not fit in the amount.
