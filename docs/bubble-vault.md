# With Bubble Vault

```text
money/
  20261214-budget-second-child/
    20261214-budget-second-child.md
```

A new snapshot is always a [Bubble Vault](https://github.com/viggomeesters/obsidian-bubble-vault) event package such as `money/20261214-budget-second-child/20261214-budget-second-child.md` in the folder you chose, usually the dossier it belongs to, with or without a Bubble Vault profile. It has `type: event` and `category: finance-budget` or `finance-balance` (next to its `finance` property), the other event properties, a title, the Back and Finder buttons and the owner block, and counts as processed into that dossier because the dashboard already shows it.

The plugin knows its notes by `category` (`finance-budget`, `finance-balance`, `finance-series`), never by folder. A note without such a category still counts when its `finance` property says `budget`, `balance` or `series`; bank months (written by another tool) are known by `finance: bank`. Older plain notes are still read.

The event name is the day you made the snapshot, the prefix from the settings (*Monthly budget: event name* and *Assets and debts: event name*) and the snapshot's name. The name of a snapshot is the note's title, not a `name` property. The plugin reads `.bubble-vault/profile.toml` for the vault's own choices: the label of the Back button, whether events get a Finder button, the classes and the name of the Activity section, which stays the last section of the note.
