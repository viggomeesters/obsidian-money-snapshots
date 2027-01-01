// Every amount and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { linesBy, partsOf, sharesIn } from "../src/covers.ts";
import { monthFlow } from "../src/flows.ts";
import { DEFAULT_CATEGORIES, parseCovers, parseLines, planLineChange, writeLines, type Line, type Snapshot } from "../src/model.ts";

const line = (key: string, category: string, cents: number, extra: Partial<Line> = {}): Line => ({ key, label: key, category, type: "asset", owner: "", cents, note: "", cells: [], ...extra });
const snap = (at: string, lines: Line[], extra: Partial<Snapshot> = {}): Snapshot => ({ path: `${at}.md`, kind: "budget", name: at, at, status: "projection", partial: false, lines, problems: [], ...extra });
const MONTHS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}`);
const costs = (all: Snapshot[], key: string, months = MONTHS) => months.map((m) => sharesIn(all, m).find((s) => s.line.key === key)?.line.cents ?? 0);

test("the months a payment is for, in English and Dutch", () => {
	const read = { "Previous month": "previous month", "volgende maand": "next month", "vorig kwartaal": "previous quarter", Kalenderjaar: "year", "2027-01": "2027-01", "2027-01 t/m 2027-06": "2027-01 to 2027-06", "2027-01-15 to 2027-02-28": "2027-01-15 to 2027-02-28", "2027-02 to 2027-02": "2027-02" };
	for (const [text, covers] of Object.entries(read)) assert.equal(parseCovers(text), covers, text);
	for (const text of ["", "soon", "2027-06 to 2027-01", "2027-01 to 2027-02-10", "constructor", "2027-01 to 2027-02 to 2027-03"]) assert.equal(parseCovers(text), "", text);
});

test("the parts of a payment add up to it", () => {
	assert.deepEqual([...partsOf("previous quarter", "2027-01", 10000)], [["2026-10", 3333], ["2026-11", 3334], ["2026-12", 3333]]);
	assert.deepEqual([...partsOf("2027-01-15 to 2027-02-28", "2027-02", 4500)], [["2027-01", 1700], ["2027-02", 2800]]);
	const year = [...partsOf("year", "2027-03", 10001).values()];
	assert.deepEqual([year.length, year.reduce((a, b) => a + b, 0)], [12, 10001]);
});

test("the column is optional, survives a write and names what it cannot read", () => {
	const plain = "| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n| Rent | Housing | 900.00 |  | rent |\n";
	assert.equal(parseLines(plain, "budget").problems.length, 0);
	const text = "| Line | Category | Amount | Note | Key | Covers |\n| --- | --- | ---: | --- | --- | --- |\n| Rent | Housing | 900.00 |  | rent | vorige maand |\n| Gas | Housing | 90.00 |  | gas | whenever |\n";
	const { lines, problems } = parseLines(text, "budget");
	assert.deepEqual([lines[0].covers, lines[1].covers, problems.length], ["previous month", "", 1]);
	const again = writeLines(text, "budget", lines.map((l) => (l.key === "rent" ? { ...l, cents: 95000 } : l)));
	assert.match(again, /vorige maand/);
	assert.match(again, /whenever/);
});

test("a first payment a month late stands in the month it is for", () => {
	const all = [snap("2027-01", [line("salary", "Income", 300000)]), snap("2027-03", [line("salary", "Income", 300000), line("mortgage", "Housing", 100000, { covers: "previous month" }), line("first-interest", "Housing", 40000, { covers: "2027-01", once: true })])];
	assert.deepEqual(costs(all, "mortgage"), [0, ...Array<number>(11).fill(100000)]);
	assert.deepEqual(costs(all, "first-interest", MONTHS.slice(0, 4)), [40000, 0, 0, 0]);
	const february = sharesIn(all, "2027-02").find((s) => s.line.key === "mortgage");
	assert.deepEqual([february?.paidIn, february?.snapshot.at], ["2027-03", "2027-03"]);
	assert.deepEqual(linesBy("liquidity", all, "2027-02", all[0]).map((l) => l.cents), [300000]);
});

test("an allowance after the quarter, also when it changes", () => {
	const benefit = (cents: number) => line("benefit", "Income", cents, { every: "quarter", due: "1, 4, 7, 10", covers: "previous quarter" });
	const all = [snap("2027-01", [benefit(30000)]), snap("2027-05", [benefit(60000)])];
	assert.deepEqual(costs(all, "benefit"), [10000, 10000, 10000, 20000, 20000, 20000, 20000, 20000, 20000, 20000, 20000, 20000]);
});

test("where a note starts to say what a payment is for, nothing counts twice or falls out", () => {
	const before = snap("2027-01", [line("rent", "Housing", 90000), line("care", "Children", 50000)]);
	const all = [before, snap("2027-04", [line("rent", "Housing", 90000, { covers: "previous month" }), line("care", "Children", 50000, { covers: "next month" })])];
	assert.deepEqual(costs(all, "rent"), Array(12).fill(90000));
	assert.deepEqual(costs(all, "care"), Array(12).fill(50000));
});

test("in the first month of all a bill paid ahead counts, but not one that only starts there", () => {
	const care = line("care", "Children", 50000, { covers: "next month" });
	assert.deepEqual(costs([snap("2027-01", [care])], "care"), Array(12).fill(50000));
	assert.deepEqual(costs([snap("2026-12", []), snap("2027-01", [care])], "care"), [0, ...Array<number>(11).fill(50000)]);
});

test("a refund for the year in ten parts is even over the year and stops there", () => {
	const all = [snap("2027-01", []), snap("2027-03", [line("refund", "Income", 12000, { covers: "year", stopped: "2028-01" })])];
	assert.deepEqual(costs(all, "refund"), Array(12).fill(10000));
	assert.deepEqual(costs(all, "refund", ["2026-12", "2028-01"]), [0, 0]);
});

test("without a known month of payment it is spread as always", () => {
	const all = [snap("2027-01", [line("tax", "Housing", 120000, { every: "year", covers: "previous month" })])];
	assert.deepEqual(costs(all, "tax", ["2027-01", "2027-08"]), [10000, 10000]);
});

test("a scenario stands in for its own month only", () => {
	const all = [snap("2027-01", [line("rent", "Housing", 90000)])];
	const scenario = snap("2027-02", [line("rent", "Housing", 120000)], { status: "scenario", path: "s.md" });
	assert.equal(sharesIn([...all, scenario], "2027-02", scenario)[0].line.cents, 120000);
	assert.equal(sharesIn([...all, scenario], "2027-02")[0].line.cents, 90000);
});

test("the costs in the overview follow those months and still agree with the bank", () => {
	const mortgage = line("mortgage", "Housing", 100000, { covers: "previous month", interest: 60000, repayment: 40000 });
	const all = [snap("2027-01", [line("salary", "Income", 300000)]), snap("2027-03", [line("salary", "Income", 300000), mortgage])];
	for (const [month, cost, cash] of [["2027-01", 0, 0], ["2027-02", 60000, 0], ["2027-03", 60000, 100000]] as const) {
		const flow = monthFlow(all, month, DEFAULT_CATEGORIES);
		assert.ok(flow);
		assert.deepEqual([flow.costs, flow.fixed], [cost, cash], month);
		assert.equal(flow.income - flow.costs, flow.toWealth - flow.reserve);
		for (const e of flow.effects) if (e.step !== "income") assert.equal(e.cash, e.cost + e.wealth - e.reserve);
	}
});

test("what a payment is for changes from a month on", () => {
	const all = [snap("2027-01", [line("rent", "Housing", 90000)])];
	const plan = planLineChange(all, "rent", { covers: "previous month" }, "2027-03", DEFAULT_CATEGORIES);
	assert.ok(typeof plan !== "string" && plan.create?.[0].covers === "previous month");
});
