# Overview

![The start of the overview: what comes in, goes out and is left over this year, and the net worth, as blocks with one number each; the twelve months of the year, and below them a dashboard](images/overview-start.png)

The first tab reads as a cash book. Four blocks give the year on screen, and this month under it:

- **Comes in**: everything you receive.
- **Goes out**: everything that leaves the bank: fixed costs, living, extras and savings.
- **Left over**: the first minus the second. Without a living budget or savings it is *Left after fixed costs*.
- **Net worth**: what you own minus what you owe.

These are the amounts of the forecast; what the bank says of a closed month stands in the twelve months below them. Click a block to go down: the year, a month, a category, one line. The switch in the year and the month shows the same money as **Real costs**: with upkeep and depreciation, without repayment, saving and investing. The path at the top brings you back. The twelve months below the blocks open a month itself, with its forecast and actual; the arrows next to them go to another year.

Below the months is a dashboard:

- **In and out**: what leaves the bank in each month of the year, by category, with the income as a line. Click a month to open it.
- **Where the money goes**: the same spending added up over the year, the largest category first.
- **Coming up**: what stands out in the next six months. A month that is short after fixed costs, one-offs, payments once or twice a year, and lines that stop with what that changes per month.
- **Net worth**: how it moved over your snapshots of assets and debts.
- **Savings, expected and real**: per month what your savings start with, what the forecast adds (what is left over, and what it puts in the savings), the balance that gives, and the real balance with the difference. A month goes on from the real balance of the month before; without one, from the expected one (a grey start), so the table also looks ahead. The savings accounts are the accounts a [bank month](bank-months.md) names with a `key`, those of the last bank month up to then; without one the table stays away, and with more than one a balance counts once all are noted. A line that puts money in the savings needs the key of that account; with another key it counts as money that went elsewhere, such as a fund. A negative line takes money out, whatever its key, unless that key is another position. What is left is taken to go to the savings, so money that stays on a current account shows up as a difference.

Every screen with something to show has the same top: the title and what it is about at the left, and what you can choose and do there at the right.

## The year

![The year 2027: the sum above, and the twelve months in rows of three with one month short](images/overview-year.png)

The months stand in rows of three, with the sum of the year above them. Each shows what is left after fixed costs, and after everything when there is a living budget or savings; a month that is short is red and named, and so is one where *Left over* drops below zero. A dashed block is a forecast. A month in which no snapshot counts is empty and stays out of the sum. A budget snapshot counts until the next one starts, as on the *Months* tab. Below the blocks the year stands as a table: what comes in, goes out and is left over per month, with the total. *Real costs* shows the same year by what each month costs.

## The month

![February in steps: income, fixed costs, living, extras and savings, with what is left after each](images/overview-month.png)

| Step | Lines |
| --- | --- |
| Income | Categories with the role *income*. |
| Fixed costs | Every cost that is not one of the steps below. |
| Living | The role *living*, and costs with the leeway *target*. |
| Extras | Costs with the leeway *deferrable*. |
| Savings and investing | The role *savings*, and lines with the leeway *wealth*, such as an extra repayment. |

A step the month has no lines for is left out. What is left at the end is **Left over**: the change of your bank balance. Below the steps the month stands as one sum: what comes in, goes out and is left over. Below it stands what the month does to your wealth: repayment, savings and what is left on the bank.

## One month: forecast, scenarios and actual

![February 2027 on the Months tab: the year as twelve blocks, the forecast with a scenario and the actual next to it, and the lines with a check box each](images/budget-snapshot.png)

Everything lands on a month. The *Months* tab opens on a month, with the arrows at the top for the one before and after. Under the title stands the year as twelve blocks, January to December, each with what is left after fixed costs and below it what is left after everything; a month that ends short says so in red. Both amounts are the forecast, and those of the bank once the month is complete: such a month has a check mark. A dotted circle is a bank month that is not complete yet, or one with totals only: that one does say how the month ended. The switch at the top chooses between [as paid, spread out and usual month](#as-paid-spread-out-and-usual-month). Below the year you choose what you see of the month:

- **Forecast**: what you expect. One forecast counts per month. A month without its own carries on from the one before; *Forecast for this month only* makes it one, and the months after then follow that new one.
- **Scenario**: pick one from the menu, or make a new one: as many as you like, each a copy you can change freely. They count nowhere and show the difference with the forecast. While one is open next to the forecast of a month, a bar at the bottom names it, says what is left over with it and leads back to the forecast. *Make this the forecast* swaps the two.
- **Actual**: what the bank says once the month is closed, per category next to the forecast, *As paid*; back on the forecast the view you had returns. Once the month is complete and has a forecast, the first line says how much more or less went out, and which category went over most. It comes from a [bank month](bank-months.md).

Three amounts stand on top: **Comes in**, **Goes out** and **Left over**. Below them smaller the parts: fixed costs, what is left after them, living, extras and savings. Click one for the calculation behind it. Under the lines of the month the same sum closes it, as in a cash book.

![What is left in February 2027: income, each group of fixed costs and the result, with the change from January](images/calculation.png)

A line is short: who it is with, its type as the only label, and in quiet words the product and whose it is; under *As paid* also when a quarterly or yearly payment falls. Everything else, such as the leeway, the account and the note, is one click away. Lines that stopped are folded away at the end of their category.

What belongs together stands together, whatever the order in the note. Within a category, or a home, the salary comes first, then the mortgage, rent and loans, then energy, water, internet and phone, then taxes, insurance, upkeep and depreciation. Other types follow by name, so all domain names stand next to each other. Lines of one type are sorted by home, person, provider and name.

**One-offs**, such as a bonus, a refund or a single bill, stand together in a block above the categories: income first, then costs, with their category next to them. The sum of the block is what they do to the month. *Left after fixed costs* and *Left over* say what is left without them. The calculation behind *Left over* says how much of each amount is one-off; in the others they are a line of their own. Turn on *One-off* under *Edit* to put a line there.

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

## As paid, spread out and usual month

The switch at the top of the *Months* tab says how you look at the months. The twelve blocks, the totals, the lines and the scenarios all follow.

- **As paid**: what your bank really receives and pays in the month. A quarterly bill of 300 stands there as 300 in the month it comes and as nothing in the others, so months differ. The app starts here, and the actuals stand here.
- **Spread out**: every amount in the month it is for. The same bill is 100 in every month, so months look alike and a change stands out.
- **Usual month**: the same as *Spread out*, without anything that is a one-off.

*As paid* and *Spread out* hold the same lines, income and repayment included; only the month differs. (The *Real costs* of the overview go one step further: no repayment, and upkeep and wear in it.)

A line that is paid per quarter, half-year or year is spread by itself: **Paid** says how often, and its amount is that of one payment. When a payment is for other months than the one it is paid in, say so under *Edit* → **Is for**:

| Is for | Example |
| --- | --- |
| The month before | A mortgage that is collected on the first of the next month. |
| The month after | An allowance or a daycare bill that comes ahead. |
| The quarter before | Child benefit that is paid once the quarter is over. |
| The whole calendar year | A tax refund for 2027 that is paid in ten parts from March on, or a yearly bonus. |
| Other months | A first payment for the middle of January to the end of February: `2027-01-15 to 2027-02-28`. |

Under *Spread out* the payment then counts in those months. It looks like any other line: when something is paid stands under *As paid* and in the details of the line. The check box switches the cost of the month on screen, *Edit* and the menu work on the month it is paid in. A payment for several months, such as a quarter, is switched off under *As paid*. A scenario counts as if its changes hold for those payments too. The payment before the first one that says so counts in its own month, so nothing counts twice or falls out.

A one-off for several months, such as a bonus for the year, is no one-off under *Spread out*: it stands in its category with its share per month. Under *As paid* it stands in the block *One-off* in the month it is paid.

A payment is found up to two years after the month it is for. With months of your own every payment of the line goes to those months. Let the line stop after its last payment, or later payments go there too.

In the *Real costs* of the overview, expenses follow the same months; income stands there in the month it comes in. A line's share follows the months in which it takes part, so switching off the month of payment, or stopping a line right after it, makes the two differ over the year. *Side by side* and *What changed* compare the amounts per month. When you do not know the month yet, every month pays its share and the line says *month unknown* (*spread* in the overview and the history).

## History

![The history of internet: a line in the chart per provider, and below it a row per month with the provider and the amount](images/history.png)

Click the name of a line for its details and its history: every amount it had in your snapshots, a row per month with who it was with, the earliest first. The list opens at today. A new job follows the one before it, because the history goes by the *type* of a line and the person it is for. Click the label of the type, such as *Internet*, for the same list without the details of the line; *Everyone* adds the lines of the others. Months without an amount are one row with `…`: nobody noted anything, or the line was switched off. With more than a year between two snapshots an amount runs on for a year, as in the charts.

The history reads your confirmed snapshots and forecasts, never a scenario. Amounts are per month, also for a yearly bill. A line without a type has a history of its own, by its key. When a snapshot skips a line for three months or less and nobody took its place, the history runs on.

## How the three fit together

![March by its real costs, with the way from costs to what leaves the bank](images/overview-costs.png)

- Added to your net worth = left over + repayment + savings and investing.
- Goes out = real costs − upkeep and depreciation that were not paid + payments from what was set aside + repayment + savings and investing ± what is paid in another month than it is for.

**Upkeep and depreciation** (a line with the type `Upkeep` or `Depreciation`) are a cost every month, while nothing leaves the bank. The line says *set aside, not paid*, and its category how much that is next to its sum. When you really pay for it, add a line of the same type with *Paid* on, usually as a one-off: it leaves the bank. Does the same snapshot also set an amount aside for that type, then that amount is the cost and the payment is not counted as a cost again. Without such an amount the payment itself is the cost.

**A mortgage or loan** split into interest and repayment counts in *Real costs* with the interest only. Such a payment stands under the costs, whatever its leeway; the repayment is what builds wealth. Without a split the whole amount counts as a cost, and a line with the type `Mortgage` or `Loan` says so.

**One-off lines**, such as a bonus or a sale, count only in the first month of their snapshot. A copy for another month leaves them behind.

**Taking money from savings** is no income: give it as a negative amount in a savings category.

## One line

![The mortgage: its amount, that it is up to date, its source, check date, leeway, interest and repayment](images/overview-line.png)

A line shows its amount, where it comes from, when it was last checked and in which perspectives it counts. An amount is *up to date* for six months after its check; then it asks for a new one. **Checked today** sets the date, **Edit** changes everything else. What is not filled in is marked, here and in the list of lines, and counted under the month.

The labels are optional columns in the note: see [snapshot notes](snapshot-notes.md#labels).
