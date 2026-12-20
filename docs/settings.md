# Settings

| Setting | Default |
| --- | --- |
| Monthly budget: folder | `Finance/Budget` |
| Assets and debts: folder | `Finance/Balance` |
| Bank months: folder | empty: the monthly budget folder |
| Note layout | Automatic |
| Monthly budget: event name, Assets and debts: event name | `budget`, `balance` |
| Currency | `EUR` |
| Budget categories | Income, Benefits, Housing, Utilities, Transport, Health, Children, Subscriptions, Debts, Savings, Living |

Budget categories are yours to rename, in any language: one per line as `Name = role`. Their order is the order and colour on the dashboard.

| Role | In the sums |
| --- | --- |
| `income` | Counts as income. |
| `expense` | Counts as fixed costs. A category the settings do not name is an expense too. |
| `savings` | Set aside before living. |
| `living` | Your budget for daily spending; taken from what is free for living. |

Example:

```text
Salary = income
Home = expense
Children = expense
Savings = savings
Groceries and fun = living
```

**Note layout** decides what a new snapshot looks like: *Plain notes* makes one note per snapshot, such as `Finance/Budget/2027-02 Second child.md`; *Event packages* makes a [Bubble Vault](bubble-vault.md) event package; *Automatic* picks events in a vault with a Bubble Vault profile and plain notes elsewhere. Existing snapshots are found by their `finance` property, wherever they live.

**Bank months: folder** is where another tool writes your [bank months](bank-months.md). The plugin never writes there; it finds bank months by their `finance` property wherever they are, and names this folder when there are none yet.
