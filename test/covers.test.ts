// Every amount and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { linesBy, partsOf, paymentFor, sharesIn } from "../src/covers.ts";
import { monthFlow } from "../src/flows.ts";
import { DEFAULT_CATEGORIES, linesFor, parseCovers, parseLines, planLineChange, withMonth, writeLines, type Line, type Snapshot } from "../src/model.ts";

const line = (key: string, category: string, cents: number, extra: Partial<Line> = {}): Line => ({ key, label: key, category, type: "asset", owner: "", cents, note: "", cells: [], ...extra });
const snap = (at: string, lines: Line[], extra: Partial<Snapshot> = {}): Snapshot => ({ path: `${at}.md`, kind: "budget", name: at, at, status: "projection", partial: false, lines, problems: [], ...extra });
const MONTHS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, "0")}`);
const costs = (all: Snapshot[], key: string, months = MONTHS) => months.map((m) => sharesIn(all, m).find((s) => s.line.key === key)?.line.cents ?? 0);

test("the months a payment is for, in English and Dutch", () => {
	const read = { "Previous month": "previous month", "volgende maand": "next month", "vorig kwartaal": "previous quarter", Kalenderjaar: "year", "2027-01": "2027-01", "2027-01 t/m 2027-06": "2027-01 to 2027-06", "2027-01-15 to 2027-02-28": "2027-01-15 to 2027-02-28", "2027-02 to 2027-02": "2027-02" };
	for (const [text, covers] of Object.entries(read)) assert.equal(parseCovers(text), covers, text);
	for (const text of ["", "soon", "2027-06 to 2027-01", "2027-01 to 2027-02-10", "constructor", "2027-01 to 2027-02 to 2027-03"]) assert.equal(parseCovers(text), "", text);
});

test("equal parts of a payment are equal, and days count for their part", () => {
	assert.deepEqual([...partsOf("previous quarter", "2027-01", 9000)], [["2026-10", 3000], ["2026-11", 3000], ["2026-12", 3000]]);
	assert.deepEqual([...partsOf("2027-01-15 to 2027-02-28", "2027-02", 4500)], [["2027-01", 1700], ["2027-02", 2800]]);
	const all = [snap("2027-01", [line("benefit", "Income", 28169, { every: "quarter", due: "1", covers: "previous quarter" }), line("refund", "Income", 10005, { covers: "year", skipped: "2027-01, 2027-02" })])];
	assert.deepEqual([new Set(costs(all, "benefit")).size, new Set(costs(all, "refund")).size], [1, 1]);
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

test("a scenario changes what is paid for its month in another one", () => {
	const rent = (cents: number) => line("rent", "Housing", cents, { covers: "previous month" });
	const care = (cents: number) => line("care", "Children", cents, { covers: "next month" });
	const all = [snap("2027-01", [rent(90000), care(50000)])];
	const at = (lines: Line[]) => sharesIn(all, "2027-02", snap("2027-02", lines, { status: "scenario", path: "s.md" }));
	assert.deepEqual(at([rent(120000), care(20000)]).map((s) => s.line.cents), [120000, 20000]);
	assert.equal(at([rent(120000)])[0].snapshot.path, "s.md");
	// Left out of the scenario it is gone; left alone it is what was planned.
	assert.deepEqual(at([care(50000)]).map((s) => [s.line.key, s.line.cents]), [["care", 50000]]);
});

test("a one-off counts once, and a bill before the first note only in its own months", () => {
	const all = [snap("2027-01", [line("deposit", "Housing", 50000, { once: true, covers: "next month" }), line("club", "Health", 30000, { every: "quarter", due: "3", covers: "next month" })])];
	assert.deepEqual(costs(all, "deposit", MONTHS.slice(0, 3)), [0, 50000, 0]);
	assert.deepEqual(costs(all, "club"), [30000, 0, 0, 30000, 0, 0, 30000, 0, 0, 30000, 0, 0]);
});

test("a note that no longer says what a payment is for leaves no gap", () => {
	const benefit = (extra: Partial<Line>) => line("benefit", "Income", 30000, { every: "quarter", due: "1, 4, 7, 10", ...extra });
	assert.deepEqual(costs([snap("2027-01", [benefit({ covers: "previous quarter" })]), snap("2027-07", [benefit({})])], "benefit"), Array(12).fill(10000));
});

test("upkeep that is paid from what was set aside is no cost in any month", () => {
	const all = [snap("2027-01", [line("aside", "Housing", 10000, { sort: "Upkeep" }), line("painter", "Housing", 30000, { sort: "Upkeep", paid: true, every: "quarter", due: "1, 4, 7, 10", covers: "previous quarter" })])];
	assert.deepEqual(MONTHS.map((m) => monthFlow(all, m, DEFAULT_CATEGORIES)?.costs), Array(12).fill(10000));
});

test("the split is that of the payment itself, also next to a month of nothing", () => {
	const mortgage = (cents: number, interest: number) => line("mortgage", "Housing", cents, { covers: "previous month", ...(cents ? { interest, repayment: cents - interest } : {}) });
	const all = [snap("2027-01", [mortgage(0, 0)]), snap("2027-02", [mortgage(100000, 10000)])];
	assert.equal(monthFlow(all, "2027-01", DEFAULT_CATEGORIES)?.costs, 10000);
	const share = sharesIn(all, "2027-01")[0];
	assert.deepEqual([share.line.cents, share.paidIn, share.snapshot.at], [100000, "2027-02", "2027-02"]);
});

test("a scenario shows in its month what it would be as the forecast, and is changed in itself", () => {
	const all = [
		snap("2027-01", [
			line("rent", "Housing", 90000, { covers: "previous month" }),
			line("refund", "Income", 12000, { covers: "year" }),
			line("tax", "Housing", 120000, { every: "year", due: "2", covers: "year" }),
			line("start", "Housing", 60000, { once: true, covers: "2027-01 to 2027-06" }),
			line("old", "Income", 3000, { covers: "year", stopped: "2027-05" }),
		]),
	];
	const copy = linesFor(all[0], "2027-06");
	const edits: ((l: Line) => Line)[] = [(l) => l, (l) => (l.key === "refund" ? { ...l, cents: 13200 } : l), (l) => (l.key === "tax" ? { ...l, cents: 150000 } : l), (l) => ({ ...l, leeway: "cancellable" })];
	const amounts = (list: Snapshot[], shown: Snapshot | null) => Object.fromEntries(sharesIn(list, "2027-06", shown).map((s) => [s.line.key, s.line.cents]));
	for (const edit of edits) {
		const scenario = snap("2027-06", copy.map(edit), { status: "scenario", path: "s.md" });
		assert.deepEqual(amounts(all, scenario), amounts([...all, { ...scenario, status: "projection" }], null));
		for (const s of sharesIn(all, "2027-06", scenario)) if (copy.some((l) => l.key === s.line.key)) assert.equal(s.snapshot.path, "s.md");
	}
});

test("a cost that is paid a month later is switched off where it is paid, and back on", () => {
	const rent = line("rent", "Housing", 90000, { covers: "previous month" });
	const all = [snap("2027-01", [rent]), snap("2027-03", [rent])];
	const payment = paymentFor(all, "2027-02", rent, all[0]);
	assert.deepEqual([payment?.snapshot.at, payment?.month], ["2027-03", "2027-03"]);
	const off = [all[0], snap("2027-03", [withMonth(rent, "2027-03", false)])];
	assert.deepEqual(costs(off, "rent", MONTHS.slice(0, 4)), [90000, 0, 90000, 90000]);
	assert.equal(paymentFor(off, "2027-02", rent, off[0])?.line.skipped, "2027-03");
	// A scenario is switched in itself; a payment for a quarter has no month of its own.
	const scenario = snap("2027-02", [rent], { status: "scenario", path: "s.md" });
	assert.equal(paymentFor(all, "2027-02", rent, scenario)?.snapshot.path, "s.md");
	const skipped = snap("2027-02", [withMonth(rent, "2027-03", false)], { status: "scenario", path: "s.md" });
	assert.equal(sharesIn(all, "2027-02", skipped)[0].line.cents, 0);
	assert.equal(paymentFor(all, "2027-02", { ...rent, covers: "previous quarter" }, all[0]), null);
});

test("switching one month leaves the months next to it alone", () => {
	const at = (all: Snapshot[]) => costs(all, "rent", MONTHS.slice(0, 5));
	const off = (covers: string, paid: string) => [snap("2027-01", [withMonth(line("rent", "Housing", 90000, { covers }), paid, false)])];
	assert.deepEqual(at(off("previous month", "2027-03")), [90000, 0, 90000, 90000, 90000]);
	assert.deepEqual(at(off("next month", "2027-01")), [90000, 0, 90000, 90000, 90000]);
	assert.deepEqual(at(off("next month", "2027-02")), [90000, 90000, 0, 90000, 90000]);
	// March can be switched as well, though its own payment, for February, is off.
	const march = off("previous month", "2027-03");
	assert.equal(paymentFor(march, "2027-03", march[0].lines[0], march[0])?.month, "2027-04");
	// Around a note that starts or stops to say what a payment is for.
	const plain = line("rent", "Housing", 90000);
	const moved = line("rent", "Housing", 90000, { covers: "previous month" });
	assert.deepEqual(at([snap("2027-01", [withMonth(plain, "2027-02", false)]), snap("2027-03", [moved])]), [90000, 0, 90000, 90000, 90000]);
	assert.deepEqual(at([snap("2027-01", [withMonth(moved, "2027-02", false)]), snap("2027-03", [plain])]), [0, 90000, 90000, 90000, 90000]);
});

test("a yearly bonus is a share of every month by costs, and basic has no one-offs at all", () => {
	const all = [snap("2027-01", [line("salary", "Income", 300000)]), snap("2027-02", [line("salary", "Income", 300000), line("bonus", "Income", 120000, { once: true, covers: "year" }), line("lawyer", "Housing", 45000, { once: true }), line("first", "Housing", 20000, { once: true, covers: "2027-01" })])];
	const seen = (perspective: "liquidity" | "costs" | "basic", month: string) => linesBy(perspective, all, month, month < "2027-02" ? all[0] : all[1]).filter((l) => l.cents).map((l) => [l.key, l.cents, l.once === true]);
	assert.deepEqual(seen("liquidity", "2027-02"), [["salary", 300000, false], ["bonus", 120000, true], ["lawyer", 45000, true], ["first", 20000, true]]);
	assert.deepEqual(seen("costs", "2027-02"), [["salary", 300000, false], ["bonus", 10000, false], ["lawyer", 45000, true]]);
	assert.deepEqual(seen("costs", "2027-01"), [["salary", 300000, false], ["bonus", 10000, false], ["first", 20000, true]]);
	assert.deepEqual(seen("costs", "2027-12"), [["salary", 300000, false], ["bonus", 10000, false]]);
	for (const month of ["2027-01", "2027-02", "2027-12"]) assert.deepEqual(seen("basic", month), [["salary", 300000, false]]);
});

test("a one-off and an ordinary line with the same key stay apart", () => {
	const first = [snap("2027-01", []), snap("2027-02", [line("mortgage", "Housing", 40000, { once: true, covers: "2027-01" })]), snap("2027-03", [line("mortgage", "Housing", 100000, { covers: "previous month" })])];
	const basic = (all: Snapshot[], month: string) => sharesIn(all, month, null, true).map((s) => s.line.cents);
	assert.deepEqual(["2027-01", "2027-02", "2027-03"].map((m) => basic(first, m)), [[], [100000], [100000]]);
	assert.deepEqual(costs(first, "mortgage", MONTHS.slice(0, 3)), [40000, 100000, 100000]);
	const bonus = [snap("2027-01", [line("bonus", "Income", 5000)]), snap("2027-03", [line("bonus", "Income", 120000, { once: true, covers: "year" })])];
	assert.deepEqual(basic(bonus, "2027-01"), [5000]);
	const share = sharesIn(bonus, "2027-01")[0];
	assert.deepEqual([share.line.cents, share.once, share.line.once === true], [15000, false, false]);
	// The overview still knows a one-off in the months around its payment.
	const bill = [snap("2027-01", []), snap("2027-02", [line("bill", "Housing", 120000, { once: true, covers: "year" })])];
	assert.deepEqual(["2027-01", "2027-02"].map((m) => monthFlow(bill, m, DEFAULT_CATEGORIES)?.effects.map((e) => [e.cost, e.line.once])), [[[10000, true]], [[10000, true]]]);
});
