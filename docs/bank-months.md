# Bank months

![The bank tab: the checks of a month in words, inflow, spending and the other totals, and the net change per account](images/bank-dashboard.png)

A bank month is one closed month of bank exports, written as a note by another tool (for example a monthly script that reads your bank's CSV). Money Snapshots only reads these notes: it never makes or changes one. They show on the **Bank** tab, and on the *Months* tab as the *Actual* of their month.

## The note

```markdown
---
finance: bank
period: 2026-11
complete: true
inflow: 5775
spent: 5520.17
net_change: 254.83
net_worth_change: 1163.03
paid_into_positions: 788.2
interest: 4.70
check_classified: nee
check_balanced: ja
check_net_worth: ja
accounts:
  - account: "…4821"
    net: 178.38
  - account: "…0917"
    net: 76.45
    key: savings-account
positions:
  - key: mortgage
    change: -437.00
    exact: true
  - key: index-fund
    change: 300.00
    exact: false
---

# Bank November 2026

## Checks

| Check | Result |
| --- | --- |
| Classified | nee |

## Lines

| Line | Category | Amount | Note | Key |
| --- | --- | ---: | --- | --- |
| Salary Robin | Income | 3200.00 |  | salary-robin |
| Electricity and gas | Utilities | 126.72 |  | electricity-and-gas |
| Supermarkets | Living | 910.20 |  |  |
| Washing machine | Living | 549.00 | replaced the old one |  |
```

| Property | Meaning |
| --- | --- |
| `finance` | `bank`. A note with this property is a bank month, wherever it lives. |
| `period` | The month, as `YYYY-MM`. |
| `complete` | `true` when the exports cover the whole month. An incomplete month is marked on the tab and drawn as an open dot. |
| `inflow`, `spent` | Money in and money out, as plain numbers. |
| `net_change` | The net change on all accounts together. |
| `net_worth_change` | The change in net worth this month. |
| `paid_into_positions` | Paid into savings, investments and loans. |
| `interest` | Interest received. |
| `check_classified`, `check_balanced`, `check_net_worth` | `ja` or `nee` (`yes`, `no`, `true` and `false` work too): every line has a category; the lines add up to the change on the accounts; the change in net worth agrees with the snapshots. Shown as a sentence with a mark. |
| `accounts` | A list of `{account, net}`: the net change per account. With a `key` the account is that position of your assets and debts. |
| `positions` | What the bank did to the balance of other positions, as `{key, change, exact}`: a repayment of 437 is a `change` of -437, a deposit is positive. `exact: false` is for an investment, whose value also changes by itself. |

The lines are read from the one table whose header is exactly `| Line | Category | Amount | Note | Key |`; other tables in the note, such as checks or a cash flow, are left alone.

- **Category** is one of your [budget categories](settings.md), or the category with the role `living` for variable spending.
- **Amount** is positive in the direction of the category's role, as in a budget snapshot: income received, money spent, money saved.
- **Key** is the key of the line in your budget snapshots it belongs to, or empty.

## Forecast and actual

![The actuals of November: per category the forecast, the actual amount and the difference, with Utilities opened per key](images/budget-actual.png)

On the *Months* tab a bank month is the *Actual* of its month. It stands next to the forecast that counts in that month, by the same rule as the chart: a snapshot counts until the next one starts, for at most a year. It shows per category the forecast, the actual amount and the difference. Open a category to see it per key. A line whose key is in the budget is booked on that budget line, in the budget's category. A budget line that saw no money shows 0. Lines without a key count toward the budget line of a living category when it has just one (variable spending has no key); elsewhere they, and keys the budget does not have, get a row of their own.

What is left after fixed costs is worked out the same way as in the forecast. A line with a key counts where its budget line counts, for example with living when that one is a *target*; a payment on an upkeep line counts as paid. Any other line in a cost category goes with the lines of that category in the month when those all count in one place, and is a fixed cost otherwise. A note with only totals and no lines cannot tell them apart, so it shows no amount after fixed costs.

*Accounts and checks* opens the same month on the bank tab, and *Next to the forecast* there brings you back.

## Does the month add up?

![November checked: the forecast, the bank and the balances as three amounts, and per position the start, what the bank did, what it should be and what it is](images/adds-up.png)

Forecast, bank and balances tell about the same month. Once a bank note says which positions it followed (`key` and `positions`), a complete month is checked per position:

> balance at the start + what the bank did = balance at the end

- An account or a loan has to fit to the cent (5 cents are left for rounding). When it does not, the difference stands there in red: a payment from an account outside the exports, a booking on the day you read the balance, or a typing error.
- What is left at an investment is its change in value.
- *Other bank accounts* is what moved on accounts that are no position of yours.

Above the table stands what the month added to your net worth by the forecast, by the bank and by the balances. The last one covers only the positions with a balance at both ends.

The balances come from your [snapshots of assets and debts](snapshot-notes.md) (also an incomplete one) and your balance notes: those dated from the last day of a month up to the 5th after it tell how that month ended. When a snapshot has the column `Checked`, a line only counts when it was checked in those days, so a balance you carried over from an earlier snapshot is never taken for a new one. A debt may be checked from the 6th of the month itself, because it is usually paid once, early in the month. Note them on the 1st: what moves between the turn of the month and a later day is not taken into account. A missing balance is not guessed. When you skip a month, the next one is checked from the last balances you did note, as long as the bank months in between are there.

It stands on the *Bank* tab, below the *Actual* of a month, and for the last closed month on the assets and debts dashboard.

## The bank tab

- The month: its three checks, inflow, spending and the other totals with the change since the month before, and the net per account.
- *Inflow and spending*: a line per month.
- *Months*: every bank month, newest first, with what came in, went out and was left over, its checks, and a total per year. Incomplete months are marked. Click one to see it at the top of the tab.

![Inflow and spending per month, and the list of months with an incomplete one marked](images/bank-months.png)

The setting **Bank months: folder** says where the bank months are written (empty: the folder of the months). Bank months are found by their `finance: bank` property wherever they are.
