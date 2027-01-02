// Every amount, account and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toBankMonth, type BankMonth } from "../src/bank.ts";
import { toSeries, toSnapshot, type Snapshot } from "../src/model.ts";
import { checkMonth, readingsAt } from "../src/reconcile.ts";

const bank = (period: string, savings: number, repaid: number, fund: number, more: Record<string, unknown> = {}): BankMonth => {
	const month = toBankMonth(`Bank ${period}.md`, { finance: "bank", period, complete: true, net_change: savings - 100, accounts: [{ account: "…1", net: savings, key: "savings" }, { account: "…2", net: -100 }], positions: [{ key: "mortgage", change: -repaid, exact: true }, { key: "fund", change: fund, exact: false }], ...more }, "");
	assert.ok(month);
	return month;
};
const balances = (date: string, savings: string, mortgage: string, fund: string, more: Record<string, unknown> = {}): Snapshot => {
	const row = (label: string, type: string, cell: string) => `| ${label} | ${type} | ${cell} |`;
	const s = toSnapshot(`${date}.md`, { finance: "balance", date, status: "actual", ...more }, `# ${date}\n\n| Position | Type | Amount | Checked |\n| --- | --- | ---: | --- |\n${row("Savings", "asset", savings)}\n${row("Mortgage", "debt", mortgage)}\n${row("Fund", "asset", fund)}\n`);
	assert.ok(s);
	return s;
};
const JAN = balances("2027-01-01", "1000.00 | 2027-01-01", "5000.00 | 2026-12-15", "300.00 | 2027-01-01");
const FEB = balances("2027-02-01", "1200.00 | 2027-02-01", "4900.00 | 2027-02-01", "362.50 | 2027-02-01");
const row = (check: ReturnType<typeof checkMonth>, key: string) => check?.rows.find((r) => r.key === key);

test("a month adds up when the bank explains the balances; an investment keeps its change in value", () => {
	const month = bank("2027-01", 200, 100, 50);
	const check = checkMonth(month, [month], [JAN, FEB]);
	assert.equal(check?.passes, true);
	assert.deepEqual(check?.rows.map((r) => [r.key, r.outcome, r.difference]), [["savings", "match", 0], ["mortgage", "match", 0], ["fund", "value", 1250]]);
	assert.deepEqual(check?.total, { start: -370000, moved: 35000, expected: -335000, end: -333750, difference: 1250 });
	assert.equal(check?.elsewhere, -10000);
});

test("a balance the bank does not explain is named", () => {
	const month = bank("2027-01", 250, 100, 50);
	const check = checkMonth(month, [month], [JAN, FEB]);
	assert.equal(check?.passes, false);
	assert.deepEqual([row(check, "savings")?.outcome, row(check, "savings")?.difference], ["off", -5000]);
});

test("a balance that was carried over or calculated is no balance", () => {
	const carried = balances("2027-02-01", "1200.00 | 2027-01-01", "4900.00 |  ", "362.50 | 2027-02-01");
	const month = bank("2027-01", 200, 100, 50);
	const check = checkMonth(month, [month], [JAN, carried]);
	assert.equal(check?.passes, null);
	assert.equal(row(check, "savings")?.outcome, "open");
	assert.equal(row(check, "mortgage")?.outcome, "open");
	assert.equal(check?.total?.moved, 5000);
	assert.equal(readingsAt("2027-01", [balances("2027-02-01", "1 | ", "1 | ", "1 | ")]).size, 0, "an empty column says nobody saw them");
	assert.deepEqual([...readingsAt("2027-01", [balances("2027-02-01", "1 | 2027-01-20", "1 | 2027-01-20", "1 | 2027-01-31")]).keys()], ["mortgage", "fund"], "halfway the month only a debt still tells how it ended");
	const plain = (date: string, status: string) => {
		const s = toSnapshot("Plain.md", { finance: "balance", date, status }, "# Plain\n\n| Position | Type | Amount |\n| --- | --- | ---: |\n| Savings | asset | 1 |\n");
		assert.ok(s);
		return readingsAt("2027-01", [s]).size;
	};
	assert.equal(plain("2027-02-01", "actual"), 1, "without the column the snapshot's own date counts");
	assert.equal(plain("2027-02-06", "actual"), 0);
	assert.equal(plain("2027-02-01", "projection"), 0);
});

test("a month without balances is bridged, but only over bank months that are there", () => {
	const [jan, feb] = [bank("2027-01", 200, 100, 50), bank("2027-02", 30, 100, 50)];
	const mar = balances("2027-03-01", "1230.00 | 2027-03-01", "4800.00 | 2027-03-01", "400.00 | 2027-03-01");
	const check = checkMonth(feb, [jan, feb], [JAN, mar]);
	assert.equal(check?.passes, true);
	assert.deepEqual([row(check, "savings")?.moved, row(check, "savings")?.start?.date], [23000, "2027-01-01"]);
	const alone = checkMonth(feb, [feb], [JAN, mar]);
	assert.equal(alone?.passes, null);
	assert.deepEqual([row(alone, "savings")?.moved, row(alone, "savings")?.start], [3000, null]);
});

test("balance notes count, and a position the bank does not follow shows only when it changed", () => {
	const home = toSeries("Home.md", { finance: "series", key: "home", type: "asset" }, "# Home\n\n| Date | Amount |\n| --- | ---: |\n| 2026-12 | 9000 |\n| 2027-01 | 9500 |\n");
	const same = toSeries("Car.md", { finance: "series", key: "car", type: "asset" }, "# Car\n\n| Date | Amount |\n| --- | ---: |\n| 2026-12 | 70 |\n| 2027-01 | 70 |\n");
	assert.ok(home && same);
	const month = bank("2027-01", 200, 100, 50);
	const check = checkMonth(month, [month], [JAN, FEB], [home, same]);
	assert.deepEqual([row(check, "home")?.moved, row(check, "home")?.difference, row(check, "home")?.outcome], [null, 50000, "value"]);
	assert.equal(row(check, "car"), undefined);
});

test("a note that names no positions, or an incomplete month, is not checked", () => {
	const old = bank("2027-01", 1, 1, 1, { accounts: [{ account: "…1", net: 1 }], positions: undefined });
	assert.equal(checkMonth(old, [old], [JAN, FEB]), null);
	const open = bank("2027-01", 200, 100, 50, { complete: false });
	assert.equal(checkMonth(open, [open], [JAN, FEB]), null);
	assert.equal(bank("2027-01", 1, 1, 1, { positions: [{ key: "x", change: "?" }] }).problems.length, 2);
});
