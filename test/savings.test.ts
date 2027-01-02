// Every amount, account and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toBankMonth } from "../src/bank.ts";
import { toSeries, toSnapshot, type CategoryRule, type Snapshot } from "../src/model.ts";
import { savingsKeys, savingsYear } from "../src/savings.ts";

const RULES: CategoryRule[] = [
	{ name: "Income", role: "income" },
	{ name: "Housing", role: "expense" },
	{ name: "Savings", role: "savings" },
];
const budget = (month: string, rows: string[]): Snapshot => {
	const s = toSnapshot(`${month}.md`, { finance: "budget", period: month, status: "projection" }, `# ${month}\n\n| Line | Category | Amount | Key |\n| --- | --- | ---: | --- |\n${rows.map((r) => `| ${r} |`).join("\n")}\n`);
	assert.ok(s);
	return s;
};
const series = (key: string, rows: string[]) => {
	const s = toSeries(`${key}.md`, { finance: "series", key, type: "asset" }, `# ${key}\n\n| Date | Amount |\n| --- | ---: |\n${rows.map((r) => `| ${r} |`).join("\n")}\n`);
	assert.ok(s);
	return s;
};
const PLAIN = budget("2027-01", ["Salary | Income | 1000.00 | salary", "Rent | Housing | 700.00 | rent"]);
const year = (keys: string[], budgets: Snapshot[], balances: ReturnType<typeof series>[], of = "2027") => savingsYear(of, keys, budgets, [], balances, RULES);

test("a month starts from the noted balance, and from the expected one as long as there is none", () => {
	const rows = year(["savings"], [PLAIN], [series("savings", ["2027-02-01 | 5250.00"])]);
	assert.equal(rows.length, 12);
	assert.deepEqual(rows[0], { month: "2027-01", start: null, noted: false, left: 30000, expected: null, actual: 525000, difference: null });
	assert.deepEqual(rows[1], { month: "2027-02", start: 525000, noted: true, left: 30000, expected: 555000, actual: null, difference: null });
	assert.deepEqual(rows[2], { month: "2027-03", start: 555000, noted: false, left: 30000, expected: 585000, actual: null, difference: null });
});

test("the real balance stands next to the expected one, and the next month goes on from the real one", () => {
	const before = budget("2026-12", ["Salary | Income | 1000.00 | salary"]);
	const rows = year(["savings"], [before, PLAIN], [series("savings", ["2026-12-31 | 5000.00", "2027-01-31 | 5250.00"])]);
	assert.deepEqual([rows[0].start, rows[0].expected, rows[0].actual, rows[0].difference], [500000, 530000, 525000, -5000]);
	assert.equal(rows[1].start, 525000);
});

test("money that goes to the savings stays in them, and money to anything else does not", () => {
	const at = (key: string, amount: string) => budget("2026-12", ["Salary | Income | 1000.00 | salary", `Aside | Savings | ${amount} | ${key}`]);
	const expected = (s: Snapshot) => year(["savings"], [s], [series("savings", ["2026-12-31 | 5000.00"])])[0].expected;
	assert.equal(expected(at("savings", "200.00")), 600000);
	assert.equal(expected(at("fund", "200.00")), 580000);
	// Taken from the savings: it pays for the rest of the month, and is gone from them.
	assert.equal(expected(at("savings", "-200.00")), 600000);
});

test("with two accounts a balance counts when both are noted", () => {
	const before = budget("2026-12", ["Salary | Income | 1000.00 | salary"]);
	const one = series("savings", ["2026-12-31 | 5000.00", "2027-01-31 | 5250.00"]);
	const rows = year(["savings", "buffer"], [before], [one, series("buffer", ["2026-12-31 | 100.00"])]);
	assert.deepEqual([rows[0].start, rows[0].actual], [510000, null]);
});

test("without an account, a balance or a budget there is nothing to show", () => {
	const known = series("savings", ["2026-12-31 | 5000.00"]);
	assert.deepEqual(year([], [PLAIN], [known]), []);
	assert.deepEqual(year(["savings"], [PLAIN], []), []);
	assert.deepEqual(year(["savings"], [], [known]), []);
});

test("the savings accounts are the accounts a bank month names", () => {
	const bank = toBankMonth("Bank.md", { finance: "bank", period: "2027-01", complete: true, accounts: [{ account: "…1", net: 5, key: "savings" }, { account: "…2", net: 5 }] }, "");
	assert.ok(bank);
	assert.deepEqual(savingsKeys([bank, bank]), ["savings"]);
});
