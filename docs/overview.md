# Overview

![The start of the overview: Liquidity, Costs and Wealth as three large blocks with one number each](images/overview-start.png)

The first tab looks at the same money in three ways:

- **Liquidity**: what comes in, what leaves the bank and what is left.
- **Costs**: what the month really costs. With upkeep and depreciation, without repayment, saving and investing.
- **Wealth**: what you own minus what you owe.

Click a block to go down: the year, a month, a category, one line. The path at the top brings you back. The twelve months below the blocks open a month itself, with its forecast and actual.

## The year

![The year 2027: the sum above, and the twelve months in rows of three with one month short](images/overview-year.png)

The months stand in rows of three, with the sum of the year above them. Each shows what is left after fixed costs, and after everything when there is a living budget or savings; a month that is short is red and named, and so is one where *Free* drops below zero. A dashed block is a forecast. A month in which no snapshot counts is empty and stays out of the sum. A budget snapshot counts until the next one starts, as on the *Months* tab. *Costs* shows the same year by what each month costs.

## The month

![February in steps: income, fixed costs, living, what can wait and savings, with what is left after each](images/overview-month.png)

| Step | Lines |
| --- | --- |
| Income | Categories with the role *income*. |
| Fixed costs | Every cost that is not one of the steps below. |
| Living | The role *living*, and costs with the leeway *target*. |
| Can wait | Costs with the leeway *deferrable*. |
| Savings and investing | The role *savings*, and lines with the leeway *wealth*, such as an extra repayment. |

A step the month has no lines for is left out. What is left at the end is **Free**: the change of your bank balance. Below it stands what the month does to your wealth: repayment, savings and what is left on the bank.

## One month: forecast, scenarios and actual

![February 2027 on the Months tab: the year as twelve blocks, the forecast with a scenario and the actual next to it, and the lines with a check box each](images/budget-snapshot.png)

Everything lands on a month. The *Months* tab shows the year as twelve blocks, January to December, each with what the forecast leaves after fixed costs. A check mark gives what it really was. Below it is the open month, with:

- **Forecast**: what you expect. One forecast counts per month. A month without its own carries on from the one before; *Forecast for this month only* makes it one, and the months after then follow that new one.
- **Scenario**: pick one from the menu, or make a new one: as many as you like, each a copy you can change freely. They count nowhere and show the difference with the forecast. *Make this the forecast* swaps the two.
- **Actual**: what the bank says once the month is closed, per category next to the forecast. It comes from a [bank month](bank-months.md).

Click **Left after fixed costs**, **Income** or **Fixed costs** for the calculation behind it:

![What is left in February 2027: income, each group of fixed costs and the result, with the change from January](images/calculation.png)

A line is short: who it is with, its type, the product and its labels. Everything else, such as the account and the note, is one click away. Lines that stopped are folded away at the end of their category.

The **check box** in front of a line says whether it takes part in this month. Switched off, it stays in sight and counts again the month after.

Amounts are plain text, so nothing changes by accident. To change one, choose **Edit** in the menu of the line (•••) and say **From** which month it is different; that starts as the month on screen.

- Earlier months keep what they had. When the month has no forecast of its own, it gets one: a copy with this change, which then counts until the next forecast starts, for at most a year.
- Later forecasts follow as long as they had the same. One that already had another amount keeps it, and so does everything after it; a confirmed forecast stays as it was too. The message afterwards names that month.
- A note, a source or another label that changes no total does not depend on the month: it changes in the whole forecast, without a new one.
- A scenario only changes itself, so its *Edit* does not ask for a month.

The menu also has:

- **Stops from** this month, or **Last payment in** this month. The line stays in sight, struck through, and **Counts again** or its check box takes it back.
- **Use this amount in later forecasts**, also where they had another one.
- **Belongs to** another home that the category already has. A new home is typed under *Edit* → *Belongs to*.

The check box works on this forecast only; after a stop it lets the line count again from this month on, and keeps the months in between off.

The choices in the menu also change the later forecasts that hold the same line, by key and name; confirmed ones stay as they were.

## Not every month

A line that is paid per quarter, half-year or year has the amount of one payment, and the months it is paid in. The open month shows what every line comes to **per month**, so a quarterly bill of 300 stands there as 100, in every month. Within a category the lines are grouped under *Monthly*, *Quarterly*, *Half-yearly*, *Yearly* and *One-off*, and a label such as *€300.00 in Jan, Apr, Jul, Oct* says what is really paid and when. Choose **Per quarter** or **Per year** to see all lines and totals over that time; a one-off stays the same in each.

Your bank pays the whole amount in the months of payment and nothing in the others. The twelve months and the actuals go by that, so they show the month in which the bill really comes. When it differs from the amounts per month, the line *At the bank in …* under the totals says what is left then. In *Costs* it counts evenly in every month. That share follows the months in which the line takes part, so switching off the month of payment, or stopping a line right after it, makes the two differ over the year. *Side by side* and *What changed* compare the amounts per month. When you do not know the month yet, every month pays its share and the label says *month unknown* (*spread* in the overview and the history).

## History

![The history of internet: a line in the chart per provider, and below it a row per month with the provider and the amount](images/history.png)

Click the name of a line for its details and its history: every amount it had in your snapshots, a row per month with who it was with, the earliest first. The list opens at today. A new job follows the one before it, because the history goes by the *type* of a line and the person it is for. Click the label of the type, such as *Internet*, for the same list without the details of the line; *Everyone* adds the lines of the others. Months without an amount are one row with `…`: nobody noted anything, or the line was switched off. With more than a year between two snapshots an amount runs on for a year, as in the charts.

The history reads your confirmed snapshots and forecasts, never a scenario. Amounts are per month, also for a yearly bill. A line without a type has a history of its own, by its key. When a snapshot skips a line for three months or less and nobody took its place, the history runs on.

## How the three fit together

![March by its costs, with the way from costs to what leaves the bank](images/overview-costs.png)

- Added to your wealth = free + repayment + savings and investing.
- Leaves the bank = costs − upkeep and depreciation that were not paid + payments from what was set aside + repayment + savings and investing.

**Upkeep and depreciation** (a line with the type `Upkeep` or `Depreciation`) are a cost every month, while nothing leaves the bank. When you really pay for it, add a line of the same type with *Paid* on, usually as a one-off: it leaves the bank. Does the same snapshot also set an amount aside for that type, then that amount is the cost and the payment is not counted as a cost again. Without such an amount the payment itself is the cost.

**A mortgage or loan** split into interest and repayment counts in Costs with the interest only. Such a payment stands under the costs, whatever its leeway; the repayment is what builds wealth. Without a split the whole amount counts as a cost, and a line with the type `Mortgage` or `Loan` says so.

**One-off lines**, such as a bonus or a sale, count only in the first month of their snapshot. A copy for another month leaves them behind.

**Taking money from savings** is no income: give it as a negative amount in a savings category.

## One line

![The mortgage: its amount, that it is up to date, its source, check date, leeway, interest and repayment](images/overview-line.png)

A line shows its amount, where it comes from, when it was last checked and in which perspectives it counts. An amount is *up to date* for six months after its check; then it asks for a new one. **Checked today** sets the date, **Edit** changes everything else. What is not filled in is marked, here and in the list of lines, and counted under the month.

The labels are optional columns in the note: see [snapshot notes](snapshot-notes.md#labels).
