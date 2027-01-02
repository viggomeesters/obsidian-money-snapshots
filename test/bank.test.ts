// Every amount, account and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { budgetActual, leftIn, checksPass, isBank, overForecast, parseCheck, sortBankMonths, toBankMonth, type BankMonth } from "../src/bank.ts";
import { budgetFor, DEFAULT_CATEGORIES, toSnapshot, type Snapshot } from "../src/model.ts";

const BANK = `---
finance: bank
period: 2027-01
complete: true
inflow: 5300.5
spent: 4210.25
net_change: 1090.25
net_worth_change: 1200
paid_into_positions: 300
interest: 1.75
check_classified: ja
check_balanced: ja
check_net_worth: nee
accounts:
  - account: "…1234"
    net: 1032.48
  - account: "…5678"
    net: 57.77
---

# Bank January 2027

## Checks

| Check | Result | Amount |
| --- | --- | ---: |
| Classified | ja | 0.00 |

## Lines

| Line | Category | Amount | Note | Key |
| --- | --- | ---: | --- | --- |
| Salary Robin | Income | 3200.00 |  | salary-robin |
| Rent | Housing | 1250.00 |  | rent |
| Energy | Utilities | 160.00 | higher than planned | energy |
| Groceries | Living | 640.25 |  |  |
| Bike repair | Transport | 85.00 |  | bike |
| Refund | Income | 12.50 |  |  |

## Cash flow

| Line | Category | Amount | Note |
| --- | --- | ---: | --- |
| Not this one | Housing | 999.00 |  |
`;

const budget = (period: string, rows: string, name = period): Snapshot => {
	const s = toSnapshot(
		`Budget/${name}.md`,
		{ finance: "budget", period },
		`# ${name}\n\n| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n${rows}\n`,
	);
	assert.ok(s);
	return s;
};

const DEC = budget(
	"2026-12",
	["| Salary Robin | Income | 3200.00 |  | salary-robin |", "| Rent | Housing | 1250.00 |  | rent |", "| Energy | Utilities | 140.00 |  | energy |", "| Living | Living | 600.00 |  | living |"].join("\n"),
);

test("a bank month is read from its properties and the one table with the bank header", () => {
	assert.ok(isBank("bank"));
	const month = toBankMonth("Budget/bank-2027-01.md", { finance: "bank", period: "2027-01", complete: true, inflow: 5300.5, spent: "4210,25", check_classified: "ja", check_balanced: true, check_net_worth: "nee", accounts: [{ account: "…1234", net: 1032.48 }, { account: "…5678", net: "57.77" }] }, BANK);
	assert.ok(month);
	assert.equal(month.name, "Bank January 2027");
	assert.equal(month.period, "2027-01");
	assert.equal(month.complete, true);
	assert.equal(month.inflow, 530050);
	assert.equal(month.spent, 421025);
	assert.equal(month.netChange, null);
	assert.deepEqual(month.checks, { classified: true, balanced: true, netWorth: false });
	assert.deepEqual(month.accounts, [
		{ account: "…1234", cents: 103248, key: "" },
		{ account: "…5678", cents: 5777, key: "" },
	]);
	assert.equal(month.lines.length, 6);
	assert.deepEqual(month.lines[3], { label: "Groceries", category: "Living", cents: 64025, note: "", key: "" });
	assert.ok(!month.lines.some((l) => l.label === "Not this one" || l.label === "Classified"));
	assert.deepEqual(month.problems, []);
});

test("a note without the bank header or period says so; other notes are no bank month", () => {
	assert.equal(toBankMonth("x.md", { finance: "budget" }, BANK), null);
	const month = toBankMonth("x.md", { finance: "bank", complete: "nee" }, "# X\n\n| Line | Category | Amount |\n| --- | --- | --- |\n| A | B | 1 |\n");
	assert.ok(month);
	assert.equal(month.complete, false);
	assert.equal(month.found, false);
	assert.equal(month.lines.length, 0);
	assert.equal(month.problems.length, 2);
});

test("checks read ja and nee; all filled in must pass", () => {
	assert.equal(parseCheck("Ja"), true);
	assert.equal(parseCheck("nee"), false);
	assert.equal(parseCheck(undefined), null);
	assert.equal(checksPass({ classified: true, balanced: true, netWorth: true }), true);
	assert.equal(checksPass({ classified: true, balanced: null, netWorth: true }), true);
	assert.equal(checksPass({ classified: true, balanced: false, netWorth: true }), false);
	assert.equal(checksPass({ classified: null, balanced: null, netWorth: null }), false);
});

test("bank months sort by period", () => {
	const a = toBankMonth("b.md", { finance: "bank", period: "2027-02" }, BANK);
	const b = toBankMonth("a.md", { finance: "bank", period: "2027-01" }, BANK);
	assert.ok(a && b);
	assert.deepEqual(sortBankMonths([a, b]).map((m) => m.period), ["2027-01", "2027-02"]);
});

test("the budget of a month follows the chart: until the next one, at most a year when one follows", () => {
	const old = budget("2024-01", "| Rent | Housing | 900.00 |  | rent |", "old");
	assert.equal(budgetFor([old, DEC], "2023-12"), null);
	assert.equal(budgetFor([old, DEC], "2024-12")?.name, "old");
	assert.equal(budgetFor([old, DEC], "2025-01"), null);
	assert.equal(budgetFor([old, DEC], "2026-12")?.name, "2026-12");
	assert.equal(budgetFor([old, DEC], "2029-06")?.name, "2026-12");
	const scenario = toSnapshot("s.md", { finance: "budget", period: "2027-01", status: "scenario" }, "| Line | Amount |\n| --- | --- |\n| A | 1 |\n");
	assert.ok(scenario);
	assert.equal(budgetFor([DEC, scenario], "2027-01")?.name, "2026-12");
});

test("budget and actual per category and per key", () => {
	const month = toBankMonth("bank.md", { finance: "bank", period: "2027-01" }, BANK);
	assert.ok(month);
	const result = budgetActual(month, [DEC], DEFAULT_CATEGORIES);
	assert.equal(result.budget?.name, "2026-12");
	const row = (c: string) => result.rows.find((r) => r.category === c);
	assert.deepEqual(result.rows.map((r) => r.category), ["Income", "Housing", "Utilities", "Transport", "Living"]);
	assert.deepEqual([row("Utilities")?.budget, row("Utilities")?.actual, row("Utilities")?.delta], [14000, 16000, 2000]);
	assert.deepEqual([row("Housing")?.budget, row("Housing")?.actual, row("Housing")?.delta], [125000, 125000, 0]);
	// A key the budget does not have is a row of its own; a line without a key goes to its own row.
	assert.deepEqual(row("Transport")?.keys.map((k) => [k.key, k.budget, k.actual]), [["bike", 0, 8500]]);
	assert.deepEqual(row("Income")?.keys.map((k) => [k.key, k.budget, k.actual]), [["salary-robin", 320000, 320000], ["", 0, 1250]]);
	// Variable spending has no key; with one living budget line it counts toward that line.
	assert.deepEqual(row("Living")?.keys.map((k) => [k.key, k.budget, k.actual, k.delta]), [["living", 60000, 64025, 4025]]);
	assert.deepEqual([row("Living")?.budget, row("Living")?.actual], [60000, 64025]);
	assert.equal(row("Living")?.role, "living");
});

test("what went over the forecast most is named, income left out", () => {
	const month = toBankMonth("bank.md", { finance: "bank", period: "2027-01" }, BANK);
	assert.ok(month);
	const compared = budgetActual(month, [DEC], DEFAULT_CATEGORIES);
	const told = overForecast(compared);
	// 20.00 energy, 85.00 bike and 40.25 living more than planned; the extra income is no part of it.
	assert.equal(told?.delta, 14525);
	assert.deepEqual([told?.most?.category, told?.most?.delta, told?.most?.line], ["Transport", 8500, "Bike repair"]);
	// One payment says nothing more; of several the largest ones are told too.
	const living = (actual: BankMonth) => {
		const result = budgetActual(actual, [DEC], DEFAULT_CATEGORIES);
		return overForecast({ ...result, rows: result.rows.filter((r) => r.category === "Living") })?.most;
	};
	assert.deepEqual([living(month)?.delta, living(month)?.payments], [4025, []]);
	const washer = { label: "Washing machine", category: "Living", cents: 70000, note: "", key: "" };
	assert.deepEqual(living({ ...month, lines: [...month.lines, washer] })?.payments.map((p) => p.label), ["Washing machine", "Groceries"]);
	const refund = { label: "Refund", category: "Living", cents: -5000, note: "", key: "" };
	assert.deepEqual(living({ ...month, lines: [...month.lines, washer, refund] })?.payments.map((p) => p.label), ["Washing machine", "Groceries"]);
	assert.equal(living({ ...month, lines: month.lines })?.line, "Groceries");
	// A note with only totals has nothing to compare per line.
	assert.equal(overForecast(budgetActual({ ...month, lines: [] }, [DEC], DEFAULT_CATEGORIES)), null);
	// More to savings is more out of the account, but no overrun.
	const fund = { label: "Fund", category: "Savings", cents: 50000, note: "", key: "" };
	const saved = overForecast(budgetActual({ ...month, lines: [...month.lines, fund] }, [DEC], DEFAULT_CATEGORIES));
	assert.deepEqual([saved?.delta, saved?.costs, saved?.most?.category], [64525, 14525, "Transport"]);
	assert.equal(overForecast({ ...compared, budget: null }), null);
	assert.equal(overForecast({ ...compared, rows: compared.rows.filter((r) => r.category === "Housing") })?.most, null);
});

test("without a budget in the month every row has a budget of 0", () => {
	const month = toBankMonth("bank.md", { finance: "bank", period: "2026-06" }, BANK);
	assert.ok(month);
	const result = budgetActual(month, [DEC], DEFAULT_CATEGORIES);
	assert.equal(result.budget, null);
	assert.ok(result.rows.every((r) => r.budget === 0 && r.delta === r.actual));
});

test("a known key lands on its budget line, whatever category the bank line has", () => {
	const content = BANK.replace("| Energy | Utilities | 160.00 |", "| Energy | Housing | 160.00 |");
	const month = toBankMonth("bank.md", { finance: "bank", period: "2027-01" }, content);
	assert.ok(month);
	const result = budgetActual(month, [DEC], DEFAULT_CATEGORIES);
	const row = (c: string) => result.rows.find((r) => r.category === c);
	assert.deepEqual([row("Utilities")?.budget, row("Utilities")?.actual], [14000, 16000]);
	assert.deepEqual([row("Housing")?.budget, row("Housing")?.actual], [125000, 125000]);
});

test("a bank month leaves what came in minus what went out, or the change on its accounts", () => {
	const month = { inflow: 300000, spent: 250000, netChange: 70000 } as BankMonth;
	assert.equal(leftIn(month), 50000);
	assert.equal(leftIn({ ...month, spent: null }), 70000);
	assert.equal(leftIn({ ...month, inflow: null, netChange: null }), null);
});
