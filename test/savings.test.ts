// Every amount, account and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toBankMonth, type BankMonth } from "../src/bank.ts";
import { toSeries, toSnapshot, type CategoryRule, type Snapshot } from "../src/model.ts";
import { savingsYear } from "../src/savings.ts";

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
const series = (key: string, rows: string[], type = "asset") => {
	const s = toSeries(`${key}.md`, { finance: "series", key, type }, `# ${key}\n\n| Date | Amount |\n| --- | ---: |\n${rows.map((r) => `| ${r} |`).join("\n")}\n`);
	assert.ok(s);
	return s;
};
const PLAIN = budget("2027-01", ["Salary | Income | 1000.00 | salary", "Rent | Housing | 700.00 | rent"]);
const bank = (period: string, keys: string[]): BankMonth => {
	const month = toBankMonth(`Bank ${period}.md`, { finance: "bank", period, complete: true, accounts: [...keys.map((key, i) => ({ account: `…${i}`, net: 5, key })), { account: "…9", net: 5 }] }, "");
	assert.ok(month);
	return month;
};
const from = (banks: BankMonth[], budgets: Snapshot[], balances: ReturnType<typeof series>[], of = "2027") => savingsYear(of, banks, budgets, [], balances, RULES);
const year = (keys: string[], budgets: Snapshot[], balances: ReturnType<typeof series>[]) => from([bank("2026-12", keys)], budgets, balances);

test("a month starts from the noted balance, and from the expected one as long as there is none", () => {
	const rows = year(["savings"], [PLAIN], [series("savings", ["2027-02-01 | 5250.00"])]);
	assert.equal(rows.length, 12);
	assert.deepEqual(rows[0], { month: "2027-01", start: null, noted: false, added: 30000, expected: null, actual: 525000, difference: null });
	assert.deepEqual(rows[1], { month: "2027-02", start: 525000, noted: true, added: 30000, expected: 555000, actual: null, difference: null });
	assert.deepEqual(rows[2], { month: "2027-03", start: 555000, noted: false, added: 30000, expected: 585000, actual: null, difference: null });
});

test("the real balance stands next to the expected one, and the next month goes on from the real one", () => {
	const before = budget("2026-12", ["Salary | Income | 1000.00 | salary"]);
	const rows = year(["savings"], [before, PLAIN], [series("savings", ["2026-12-31 | 5000.00", "2027-01-31 | 5250.00"])]);
	assert.deepEqual([rows[0].start, rows[0].expected, rows[0].actual, rows[0].difference], [500000, 530000, 525000, -5000]);
	assert.equal(rows[1].start, 525000);
});

test("money that goes to the savings stays in them, and money to anything else does not", () => {
	const at = (key: string, amount: string) => budget("2026-12", ["Salary | Income | 1000.00 | salary", `Aside | Savings | ${amount} | ${key}`]);
	const fund = series("fund", ["2026-12-31 | 100.00"]);
	const expected = (s: Snapshot) => year(["savings"], [s], [series("savings", ["2026-12-31 | 5000.00"]), fund])[0].expected;
	assert.equal(expected(at("savings", "200.00")), 600000);
	assert.equal(expected(at("fund", "200.00")), 580000);
	// Taken from the savings: it pays for the rest of the month, and is gone from them.
	assert.equal(expected(at("savings", "-200.00")), 600000);
	assert.equal(expected(at("from-savings", "-200.00")), 600000);
	// Sold from a fund: new money for the savings.
	assert.equal(expected(at("fund", "-200.00")), 620000);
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

test("the accounts of a month are those of the last bank month up to it, and a debt is no savings", () => {
	const old = series("old", ["2026-11-30 | 5000.00", "2026-12-31 | 5200.00"]);
	const fresh = series("new", ["2026-12-31 | 9000.00", "2027-01-31 | 9100.00"]);
	const before = budget("2026-12", ["Salary | Income | 1000.00 | salary"]);
	const banks = [bank("2026-12", ["old", "card"]), bank("2027-01", ["new", "card"])];
	const all = [old, fresh, series("card", ["2026-12-31 | 50.00"], "debt")];
	assert.deepEqual(from(banks, [before], all, "2026").slice(-1).map((r) => [r.start, r.actual]), [[500000, 520000]]);
	assert.deepEqual(from(banks, [before], all).slice(0, 1).map((r) => [r.start, r.expected, r.difference]), [[900000, 1000000, -90000]]);
	// Without a balance of the new account the old one does not stand in for it.
	assert.equal(from(banks, [before], [old, series("new", ["2027-01-31 | 9100.00"]), all[2]])[0].start, null);
});
