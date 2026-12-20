# Settings

| Setting | Default |
| --- | --- |
| Monthly budget: folder | `Finance/Budget` |
| Assets and debts: folder | `Finance/Balance` |
| Bank months: folder | empty: the monthly budget folder |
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

A new snapshot is always a [Bubble Vault](bubble-vault.md) event package. Existing snapshots are found by their `category` or `finance` property, wherever they live.

**Bank months: folder** is where another tool writes your [bank months](bank-months.md). The plugin never writes there; it finds bank months by their `finance` property wherever they are, and names this folder when there are none yet.
