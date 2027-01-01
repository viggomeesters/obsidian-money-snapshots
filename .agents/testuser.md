# Test user: Money Snapshots

## Safe copy

Only the invented household from `scripts/screenshots.mjs`; never a vault of your own. Linux with Obsidian in `/usr/lib/obsidian`.

```bash
npm ci && npm run build
node scripts/testuser-copy.mjs ms-sam 9351 1280x800
node scripts/testuser-copy.mjs ms-kim 9353 390x844 --phone
```

`tu.cjs` belongs to a separate skill for test users, outside this repository; any tool that drives a browser over a debugging port will do.

Each copy has its own vault, profile and port, and is ready for `tu.cjs <session> look`. Skip `tu.cjs start`: the script wrote the session's state. The script stops when a second window is open, because forms would open there and the tester would see nothing happen.

Stop with `tu.cjs <session> stop`. Then delete `~/.cache/obsidian-money-snapshots/testuser`, once no process uses a profile in it.

`tu.cjs` does not list the items of a pop-up menu: tell testers to use `key ArrowDown` and `key Enter`. It cannot swipe sideways.

## Who uses it

People who keep a household budget in Obsidian and look at it a few times a month, on a laptop and on a phone. One of them usually enters things; the other only wants an answer.

## Roles

| Role | Knows | Does not know | Window |
|---|---|---|---|
| Sam, teacher | The household, everyday words | Bookkeeping, this app | 1280x800 |
| Alex, planner | Spreadsheets, precise, impatient | This app, Obsidian | 1280x800 |
| Kim, nurse | The household, little patience | Bookkeeping, this app | 390x844 phone |

## Goals

The invented household is dated around 1 January 2027; tell testers that is today.

| Goal, in the user's words | Role | Right answer (never shown to the tester) | How to check |
|---|---|---|---|
| How much is left at the bank after everything in February is paid, and why is it tight? | Sam | €1,647.33 short; the boiler (€3,200), partly covered by a bonus. €473 is only after fixed costs; −€2,595.83 is the Costs view | The tester's answer |
| What does our home insurance cost, and when is it paid? | Sam | €462 a year, in March | The tester's answer |
| Internet goes to €60 a month from April; earlier months stay as they are | Alex | April and every later month €60, also in the forecast that starts in May; before April €45 | `Fiber 1000` in the copy's forecast notes |
| What would March look like without the train pass, without touching the real plan? | Alex | €64 more left; the real plan unchanged | A new scenario note; `Train pass` still in the real forecasts |
| How much more than planned did we spend in November, and on what? | Kim | €442.44; the washing machine (€549, Living) | The tester's answer |
| What is really ours after selling and paying off everything, and how much did that grow in 2026? | Kim | €145,450; +€42,050. +€11,350 is only since September | The tester's answer |

## Deliberate choices

- Three views on a month (Cash flow, Costs, Usual month) with Costs as the default, and the overview in Cash flow: `docs/overview.md`.
- Every screen has the same header, and monthly is not labelled: only what differs gets a label.
- Amounts are changed in a form, not in text boxes in the list.

## Out of scope

Other people's vaults, publishing, and how the Markdown notes look.
