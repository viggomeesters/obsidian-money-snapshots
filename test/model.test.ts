// Every amount and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	balanceTotals,
	budgetSeries,
	budgetTotals,
	byCategory,
	categoryOrder,
	compareRows,
	DEFAULT_CATEGORIES,
	diffLines,
	effectiveBudget,
	newKey,
	newTable,
	parseAmount,
	parseCategories,
	parseLines,
	previousOf,
	slug,
	sortSnapshots,
	yearStart,
	storeAmount,
	toSnapshot,
	totalProperties,
	writeLines,
	type Line,
	type Snapshot,
} from "../src/model.ts";

const BUDGET = `---
finance: budget
---

# December 2026

| Line | Category | Amount | Note | Key |
| --- | --- | ---: | --- | --- |
| Salary Robin | Income | 3200.00 |  | salary-robin |
| Salary Sam | Income | 2100.50 | four days | salary-sam |
| Rent | Housing | 1250.00 |  | rent |
| Electricity | Utilities | 85.00 |  | electricity |
| Index fund | Savings | 300.00 |  | index-fund |
| Groceries and fun | Living | 1400.00 |  | living |

## Activity
`;

const line = (key: string, cents: number, extra: Partial<Line> = {}): Line => ({ key, label: key, category: "Housing", type: "asset", owner: "", cents, note: "", cells: [], ...extra });
const snap = (name: string, at: string, lines: Line[], extra: Partial<Snapshot> = {}): Snapshot => ({ path: `${name}.md`, kind: "budget", name, at, status: "actual", partial: false, lines, problems: [], ...extra });

test("parseAmount reads what people type", () => {
	assert.equal(parseAmount("1911.97"), 191197);
	assert.equal(parseAmount("1.911,97"), 191197);
	assert.equal(parseAmount("€ 1,911.97"), 191197);
	assert.equal(parseAmount("1911,97"), 191197);
	assert.equal(parseAmount("1.250"), 125000);
	assert.equal(parseAmount("1,250"), 125000);
	assert.equal(parseAmount("0.125"), 13);
	assert.equal(parseAmount("12,5"), 1250);
	assert.equal(parseAmount("1 250"), 125000);
	assert.equal(parseAmount("-20"), -2000);
	assert.equal(parseAmount("−20,10"), -2010);
	assert.equal(parseAmount("(35)"), -3500);
	assert.equal(parseAmount("1.234.567"), 123456700);
	assert.equal(parseAmount("0"), 0);
	assert.equal(parseAmount(""), null);
	assert.equal(parseAmount("n/a"), null);
});

test("storeAmount writes plain numbers and round-trips", () => {
	assert.equal(storeAmount(191197), "1911.97");
	assert.equal(storeAmount(-5), "-0.05");
	assert.equal(storeAmount(100000), "1000.00");
	for (const cents of [0, 1, 99, 100, 123456789, -250]) assert.equal(parseAmount(storeAmount(cents)), cents);
});

test("slug", () => {
	assert.equal(slug("Salary Robin"), "salary-robin");
	assert.equal(slug("  Crèche & after-school "), "creche-after-school");
});

test("parseLines reads the table", () => {
	const { lines, problems, found } = parseLines(BUDGET);
	assert.equal(found, true);
	assert.deepEqual(problems, []);
	assert.equal(lines.length, 6);
	assert.deepEqual(
		lines.map((l) => [l.key, l.category, l.cents]),
		[
			["salary-robin", "Income", 320000],
			["salary-sam", "Income", 210050],
			["rent", "Housing", 125000],
			["electricity", "Utilities", 8500],
			["index-fund", "Savings", 30000],
			["living", "Living", 140000],
		],
	);
	assert.equal(lines[1].note, "four days");
});

test("parseLines reports what it cannot read and keeps keys unique", () => {
	const { lines, problems } = parseLines("| Line | Amount |\n| --- | --- |\n| Rent | soon |\n| Rent | 10 |\n|  | 5 |\n");
	assert.deepEqual(lines.map((l) => [l.key, l.cents]), [["rent", 0], ["rent-2", 1000]]);
	assert.equal(problems.length, 2);
});

test("parseLines skips tables without an amount and tables in code", () => {
	assert.equal(parseLines("| A | B |\n| --- | --- |\n| 1 | 2 |\n").found, false);
	assert.equal(parseLines("```\n| Line | Amount |\n| --- | --- |\n| Rent | 1 |\n```\n").found, false);
});

test("parseLines reads a balance with types and escaped pipes", () => {
	const { lines } = parseLines("| Position | Type | Group | Owner | Amount |\n| --- | --- | --- | --- | ---: |\n| Savings a\\|b | asset | Savings | Robin | 12000 |\n| Mortgage | debt | Home | | 250000 |\n");
	assert.equal(lines[0].label, "Savings a|b");
	assert.equal(lines[0].owner, "Robin");
	assert.equal(lines[1].type, "debt");
	assert.deepEqual(balanceTotals(lines), { assets: 1200000, debts: 25000000, net: -23800000 });
});

test("writeLines replaces only the table", () => {
	const { lines } = parseLines(BUDGET);
	const out = writeLines(BUDGET, "budget", lines.map((l) => (l.key === "rent" ? { ...l, cents: 130000 } : l)));
	assert.equal(out, BUDGET.replace("| Rent | Housing | 1250.00 |", "| Rent | Housing | 1300.00 |"));
	// Writing what was read changes nothing.
	assert.equal(writeLines(BUDGET, "budget", lines), BUDGET);
});

test("writeLines keeps unknown columns and adds missing ones", () => {
	const note = "| Line | Paid from | Amount |\n| --- | --- | --- |\n| Rent | joint account | 1250 |\n\nText after.\n";
	const { lines } = parseLines(note);
	const out = writeLines(note, "budget", [...lines, { ...line("gym", 2500), label: "Gym", category: "Subscriptions" }]);
	assert.equal(
		out,
		"| Line | Paid from | Amount | Category | Note | Key |\n| --- | --- | --- | --- | --- | --- |\n| Rent | joint account | 1250 |  |  | rent |\n| Gym |  | 25.00 | Subscriptions |  | gym |\n\nText after.\n",
	);
});

test("writeLines puts a new table before the Activity section and keeps CRLF", () => {
	const out = writeLines("# Title\r\n\r\n## Activity\r\n\r\n> bubble\r\n", "budget", [line("rent", 100, { label: "Rent" })]);
	assert.equal(out, "# Title\r\n\r\n| Line | Category | Amount | Note | Key |\r\n| --- | --- | ---: | --- | --- |\r\n| Rent | Housing | 1.00 |  | rent |\r\n\r\n## Activity\r\n\r\n> bubble\r\n");
	assert.equal(writeLines("# Title\n", "budget", []), "# Title\n\n| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n");
});

test("newTable and newKey", () => {
	assert.equal(newTable("balance", [line("home", 30000000, { label: "Home", category: "Home", owner: "Both" })]), "| Position | Type | Group | Owner | Amount | Note | Key |\n| --- | --- | --- | --- | ---: | --- | --- |\n| Home | asset | Home | Both | 300000.00 |  | home |");
	assert.equal(newKey("Rent", [line("rent", 1), line("rent-2", 1)]), "rent-3");
	assert.equal(newKey("!!!", []), "line");
});

test("toSnapshot needs a finance property and a usable time", () => {
	assert.equal(toSnapshot("a.md", {}, BUDGET), null);
	const ok = toSnapshot("x/20261214-budget-december.md", { finance: "budget", period: "2026-12", status: "projection" }, BUDGET);
	assert.equal(ok?.name, "December 2026");
	assert.equal(toSnapshot("x/20261214-budget-december.md", { finance: "budget" }, "")?.name, "20261214-budget-december");
	assert.equal(ok?.at, "2026-12");
	assert.equal(ok?.status, "projection");
	assert.deepEqual(ok?.problems, []);
	assert.equal(toSnapshot("a.md", { finance: "budget", period: "2026-12-01" }, BUDGET)?.at, "2026-12");
	assert.equal(toSnapshot("a.md", { finance: "balance", date: "2026-12" }, BUDGET)?.at, "2026-12-01");
	const bad = toSnapshot("a.md", { finance: "Balance", date: "soon", name: "Now" }, "no table");
	assert.equal(bad?.at, "");
	assert.equal(bad?.problems.length, 2);
});

test("budget totals follow the roles", () => {
	const { lines } = parseLines(BUDGET);
	assert.deepEqual(budgetTotals(lines, DEFAULT_CATEGORIES), { income: 530050, expenses: 133500, savings: 30000, living: 140000, free: 366550, left: 226550 });
	assert.deepEqual(totalProperties("budget", lines, DEFAULT_CATEGORIES), { income: 5300.5, expenses: 1335, savings: 300, free: 3665.5 });
	// A category the settings do not name is an expense.
	assert.equal(budgetTotals([line("x", 100, { category: "Pets" })], DEFAULT_CATEGORIES).expenses, 100);
});

test("categories from text", () => {
	assert.deepEqual(parseCategories("Inkomen = income\nWonen\nwonen = savings\nRaar = nope\n\nSparen = SAVINGS"), [
		{ name: "Inkomen", role: "income" },
		{ name: "Wonen", role: "expense" },
		{ name: "Sparen", role: "savings" },
	]);
	assert.deepEqual(categoryOrder(["Pets", "housing", "Income", "Art"], DEFAULT_CATEGORIES), ["Income", "Housing", "Art", "Pets"]);
	const groups = byCategory(parseLines(BUDGET).lines, ["Income", "Housing"]);
	assert.deepEqual(groups.map((g) => [g.category, g.cents]), [["Income", 530050], ["Housing", 125000], ["Utilities", 8500], ["Savings", 30000], ["Living", 140000]]);
});

test("a budget snapshot counts until the next one starts", () => {
	const dec = snap("December", "2026-12", [line("rent", 100)]);
	const feb = snap("Second child", "2027-02", [line("rent", 100), line("daycare", 50)], { status: "projection" });
	const series = budgetSeries([feb, dec], "2026-12");
	assert.deepEqual(series.map((p) => [p.month, p.snapshot?.name, p.starts]), [
		["2026-12", "December", true],
		["2027-01", "December", false],
		["2027-02", "Second child", true],
	]);
	// The series runs on to the current month.
	assert.equal(budgetSeries([dec], "2027-03").length, 4);
	assert.equal(budgetSeries([dec], "2030-12", 12).length, 12);
	// Between two snapshots a budget counts for a year; the rest is one gap.
	const old = snap("Student", "2018-04", [line("rent", 100)]);
	const far = budgetSeries([old, dec], "2027-01");
	assert.equal(far.length, 12 + 1 + 2);
	assert.deepEqual([far[11].month, far[11].snapshot?.name], ["2019-03", "Student"]);
	assert.deepEqual([far[12].month, far[12].snapshot, far[12].through], ["2019-04", null, "2026-11"]);
	assert.deepEqual([far[13].month, far[13].snapshot?.name, far[13].starts], ["2026-12", "December", true]);
	// Exactly a year apart leaves no gap.
	assert.equal(budgetSeries([snap("a", "2025-12", []), dec], "2026-12").every((p) => p.snapshot), true);
	assert.equal(budgetSeries([snap("a", "2025-11", []), dec], "2026-12").filter((p) => !p.snapshot).length, 1);
	assert.equal(effectiveBudget([dec, feb], "2027-01")?.name, "December");
	assert.equal(effectiveBudget([dec, feb], "2027-06")?.name, "Second child");
	assert.equal(effectiveBudget([dec, feb], "2026-11"), null);
});

test("in the same month an actual snapshot counts over a projection", () => {
	const guess = snap("Guess", "2027-02", [], { status: "projection" });
	const real = snap("As it was", "2027-02", []);
	assert.deepEqual(sortSnapshots([real, guess]).map((s) => s.name), ["Guess", "As it was"]);
	assert.equal(effectiveBudget([real, guess], "2027-02")?.name, "As it was");
	assert.equal(previousOf(real, [real, guess])?.name, "Guess");
	assert.equal(previousOf(guess, [real, guess]), null);
});

test("diffLines names new, gone and changed lines, largest first", () => {
	const changes = diffLines([line("rent", 100), line("gym", 30), line("phone", 20)], [line("rent", 100), line("phone", 25), line("daycare", 500)]);
	assert.deepEqual(changes.map((c) => [c.key, c.before, c.after, c.delta]), [
		["daycare", null, 500, 500],
		["gym", 30, null, -30],
		["phone", 20, 25, 5],
	]);
});

test("compareRows puts snapshots side by side by key", () => {
	const rows = compareRows([snap("a", "2026-12", [line("rent", 100, { label: "Rent" })]), snap("b", "2027-02", [line("rent", 120, { label: "Rent (new flat)" }), line("daycare", 50)])]);
	assert.deepEqual(rows.map((r) => [r.key, r.label, r.cents]), [
		["rent", "Rent (new flat)", [100, 120]],
		["daycare", "daycare", [null, 50]],
	]);
});

test("the name of a snapshot is its title unless it has a name property", async () => {
	const { titleOf, withTitle, kindInText } = await import("../src/model.ts");
	assert.equal(titleOf(BUDGET), "December 2026");
	assert.equal(titleOf("---\na: 1\n---\n```\n# not this\n```\ntext\n"), "");
	assert.equal(toSnapshot("a.md", { finance: "budget", period: "2026-12" }, BUDGET)?.name, "December 2026");
	assert.equal(toSnapshot("a.md", { finance: "budget", period: "2026-12", name: "Winter" }, BUDGET)?.name, "Winter");
	assert.equal(withTitle(BUDGET, "Winter | plan"), BUDGET.replace("# December 2026", "# Winter | plan"));
	assert.equal(withTitle("no title\n", "x"), null);
	assert.equal(kindInText(BUDGET), "budget");
	assert.equal(kindInText('---\nfinance: "balance"\n---\n'), "balance");
	assert.equal(kindInText("finance: budget\n"), null);
});

test("parseAmount takes a currency and refuses what is no amount", () => {
	assert.equal(parseAmount("1.250,00 kr."), 125000);
	assert.equal(parseAmount("kr. 100"), 10000);
	assert.equal(parseAmount("Rs. 500"), 50000);
	assert.equal(parseAmount("EUR 12,50"), 1250);
	assert.equal(parseAmount("−€ 20"), -2000);
	assert.equal(parseAmount("(5)"), -500);
	for (const bad of ["5-3", "2026-12-31", "3x40", "1e3", "tbd", "--5", ""]) assert.equal(parseAmount(bad), null, bad);
});

test("writeLines keeps rows and cells it does not change", () => {
	const note = "# T\n\n|Line|Type|Amount|ID|Key|\n|:--|:-:|--:|--|--|\n| Rent | fixed | 1.250,00 | NL12 INGB | rent |\n|  | subtotal | 500 |\n| Gym | flex | tbd | X 1 | gym | extra |\n| Car | flex | 10 |  | car |\n\nAfter\n";
	const { lines } = parseLines(note);
	assert.equal(lines.length, 3);
	assert.equal(writeLines(note, "budget", lines), note.replace("|Line|Type|Amount|ID|Key|\n|:--|:-:|--:|--|--|", "| Line | Type | Amount | ID | Key | Category | Note |\n| :-- | :-: | --: | -- | -- | --- | --- |").replace("| NL12 INGB | rent |\n", "| NL12 INGB | rent |  |  |\n").replace("| X 1 | gym | extra |", "| X 1 | gym |  |  | extra |").replace("|  | car |", "|  | car |  |  |"));
	const full = "| Line | Category | Amount | Note | Key |\n|:--|--|--:|--|--|\n|Rent|Housing|1.250,00||rent|\n| | subtotal | 500 |\n| Gym | Fun | tbd |  | gym | extra |\n| Car | Fun | 10 |  | car |\n";
	const read = parseLines(full).lines;
	assert.equal(writeLines(full, "budget", read), full);
	const edited = writeLines(full, "budget", read.map((l) => (l.key === "car" ? { ...l, cents: 2000 } : l)));
	assert.equal(edited, full.replace("| Car | Fun | 10 |", "| Car | Fun | 20.00 |"));
	const removed = writeLines(full, "budget", read.filter((l) => l.key !== "rent"));
	assert.ok(removed.includes("| | subtotal | 500 |") && removed.includes("| tbd |") && !removed.includes("Rent"));
});

test("a balance reports an unknown type and reads common words for a debt", () => {
	const note = "| Position | Type | Amount |\n| --- | --- | --- |\n| Loan | liabilities | 100 |\n| Odd | weird | 5 |\n";
	const { lines, problems } = parseLines(note, "balance");
	assert.equal(lines[0].type, "debt");
	assert.equal(problems.length, 1);
	assert.match(problems[0], /weird/);
	assert.ok(writeLines(note, "balance", lines).includes("| Odd | weird | 5 |"));
});

test("tables in the properties are skipped and a title in code is left alone", async () => {
	const { withTitle, kindInText } = await import("../src/model.ts");
	const note = "---\nfinance: budget # mine\ntext: |\n  | Line | Amount |\n  | --- | --- |\n  | A | 1 |\n---\n```\n# not this\n```\n# Old\n\n| Line | Amount |\n| --- | --- |\n| B | 2 |\n";
	assert.deepEqual(parseLines(note).lines.map((l) => l.label), ["B"]);
	assert.equal(withTitle(note, "New"), note.replace("# Old", "# New"));
	assert.equal(kindInText(note), "budget");
});

test("scenarios and incomplete snapshots stay out of the timeline", async () => {
	const { timeline, toSnapshot } = await import("../src/model.ts");
	const a = snap("a", "2026-01", [line("rent", 100)]);
	const what = snap("what-if", "2026-02", [line("rent", 500)], { status: "scenario" });
	const half = snap("half", "2026-03", [line("rent", 50)], { partial: true });
	const b = snap("b", "2026-04", [line("rent", 120)]);
	const all = [a, what, half, b];
	assert.deepEqual(timeline(all).map((s) => s.name), ["a", "b"]);
	assert.deepEqual(budgetSeries(all, "2026-04").map((p) => p.snapshot?.name), ["a", "a", "a", "b"]);
	assert.equal(effectiveBudget(all, "2026-03")?.name, "a");
	assert.equal(previousOf(b, all)?.name, "a");
	assert.equal(previousOf(what, all)?.name, "a");
	assert.equal(previousOf(half, all)?.name, "a");
	assert.equal(previousOf(a, all), null);
	const read = toSnapshot("x.md", { finance: "budget", period: "2026-05", status: "Scenario", partial: "true" }, "| Line | Amount |\n| --- | --- |\n| A | 1 |\n");
	assert.equal(read?.status, "scenario");
	assert.equal(read?.partial, true);
	assert.equal(toSnapshot("x.md", { finance: "budget", period: "2026-05" }, "")?.partial, false);
});

test("a balance series is read from a note and joins the snapshots per position", async () => {
	const { toSeries, positionTrends } = await import("../src/model.ts");
	const note = "---\nfinance: series\n---\n# Student loan\n\n| Date | Amount | Note |\n| --- | ---: | --- |\n| 2024-03 | 21.000,00 | statement |\n| 2024-01-15 | 22000 |  |\n| soon | 5 |  |\n| 2025-06-30 | 19000 |  |\n";
	const series = toSeries("loan.md", { finance: "series", key: "Student Loan", type: "debt", group: "Loans", owner: "Sam" }, note);
	assert.ok(series);
	assert.equal(series.key, "student-loan");
	assert.equal(series.type, "debt");
	assert.deepEqual(series.points.map((p) => [p.date, p.cents]), [["2024-01-15", 2200000], ["2024-03-31", 2100000], ["2025-06-30", 1900000]]);
	assert.equal(series.problems.length, 1);
	assert.equal(toSeries("x.md", { finance: "budget" }, note), null);
	const bal = (name: string, at: string, cents: number, extra: Partial<Snapshot> = {}) => snap(name, at, [line("student-loan", cents, { label: "Loan Sam", type: "debt", category: "Debts" })], { kind: "balance", ...extra });
	const trends = positionTrends([bal("june", "2025-06-30", 1890000), bal("half", "2025-09-01", 1850000, { partial: true }), bal("plan", "2026-01-01", 1, { status: "projection" }), bal("what", "2026-02-01", 2, { status: "scenario" })], [series]);
	assert.equal(trends.length, 1);
	assert.equal(trends[0].label, "Loan Sam");
	assert.deepEqual(trends[0].points.map((p) => [p.date, p.cents]), [["2024-01-15", 2200000], ["2024-03-31", 2100000], ["2025-06-30", 1890000], ["2025-09-01", 1850000]]);
});

test("net worth per month counts the last known balance of every position", async () => {
	const { netWorthEstimate } = await import("../src/model.ts");
	const series = (key: string, type: "asset" | "debt", points: [string, number][]) => ({ path: `${key}.md`, key, label: key, type, group: "", owner: "", points: points.map(([date, cents]) => ({ date, cents, note: "", path: `${key}.md` })), problems: [] });
	const whole = snap("whole", "2024-03-10", [line("home", 30000000, { type: "asset" }), line("loan", 2000000, { type: "debt" })], { kind: "balance" });
	const half = snap("half", "2024-05-02", [line("savings", 500000, { type: "asset" })], { kind: "balance", partial: true });
	const what = snap("what", "2024-04-01", [line("home", 1, { type: "asset" })], { kind: "balance", status: "scenario" });
	const points = netWorthEstimate([whole, half, what], [series("loan", "debt", [["2024-01-31", 2100000], ["2024-04-30", 1900000]]), series("old", "asset", [["2024-01-15", 100000]]), series("stale", "asset", [["2021-12-31", 700000]])]);
	const at = (month: string) => points.find((p) => p.date.startsWith(month));
	// The complete snapshot does not list "old" and "stale": they stop.
	assert.deepEqual([at("2024-03")?.assets, at("2024-03")?.debts, at("2024-03")?.net], [30000000, 2000000, 28000000]);
	// A later balance note and an incomplete snapshot move their own position only.
	assert.deepEqual([at("2024-05")?.assets, at("2024-05")?.debts, at("2024-05")?.positions], [30500000, 1900000, 3]);
	// January knows the loan only, far too little next to a snapshot with a home: left out.
	assert.equal(at("2024-01"), undefined);
	assert.equal(points[0].date, "2024-03-31");
	assert.equal(points[points.length - 1].date, "2024-05-31");
	// Without a complete snapshot there is nothing to measure against: every month with a balance counts, for two years.
	const loose = netWorthEstimate([half], [series("stale", "asset", [["2021-12-31", 700000]])]);
	assert.equal(loose[0].date, "2021-12-31");
	assert.equal(loose.find((p) => p.date.startsWith("2023-11"))?.assets, 700000);
	assert.equal(loose.find((p) => p.date.startsWith("2023-12")), undefined);
	assert.equal(loose[loose.length - 1].assets, 500000);
	// Two years, whatever the length of the month.
	const feb = netWorthEstimate([], [series("a", "asset", [["2022-02-28", 100], ["2024-06-30", 100]])]);
	assert.equal(feb.filter((p) => p.date < "2024-06").length, 24);
	assert.equal(feb.find((p) => p.date.startsWith("2024-02")), undefined);
	// A month with a complete snapshot of its own is measured against that one, not against a later, larger one.
	const car = snap("car", "2024-04-02", [line("home", 30000000, { type: "asset" }), line("car", 20000000, { type: "asset" })], { kind: "balance" });
	const small = snap("small", "2024-03-10", [line("home", 30000000, { type: "asset" })], { kind: "balance" });
	assert.deepEqual(netWorthEstimate([small, car], []).map((p) => [p.date, p.assets]), [["2024-03-31", 30000000], ["2024-04-30", 50000000]]);
	// A position a complete snapshot dropped comes back when it is noted again; a projection never counts.
	const plan = snap("plan", "2024-07-01", [line("home", 1, { type: "asset" })], { kind: "balance", status: "projection" });
	const back = netWorthEstimate([whole, plan], [series("old", "asset", [["2024-01-15", 100000], ["2024-06-02", 150000]])]);
	assert.equal(back.find((p) => p.date.startsWith("2024-05"))?.assets, 30000000);
	assert.equal(back.find((p) => p.date.startsWith("2024-06"))?.assets, 30150000);
	assert.equal(back[back.length - 1].date, "2024-06-30");
	// Three quarters of what the nearest complete snapshot owns must be known.
	const pair = snap("pair", "2024-09-30", [line("x", 7400, { type: "asset" }), line("y", 2600, { type: "asset" })], { kind: "balance" });
	assert.equal(netWorthEstimate([pair], [series("x", "asset", [["2024-07-31", 7400]])])[0].date, "2024-09-30");
	assert.equal(netWorthEstimate([pair], [series("x", "asset", [["2024-07-31", 7400]]), series("y2", "asset", [["2024-07-31", 1]])]).length, 1);
	const most = snap("most", "2024-09-30", [line("x", 7500, { type: "asset" }), line("y", 2500, { type: "asset" })], { kind: "balance" });
	assert.equal(netWorthEstimate([most], [series("x", "asset", [["2024-07-31", 7500]])])[0].date, "2024-07-31");
});

test("a snapshot is known by its category, with the finance property as fallback", async () => {
	const { toSeries, financeOf, kindInText } = await import("../src/model.ts");
	const balance = "# Home\n\n| Label | Type | Group | Owner | Amount | Note | Key |\n| --- | --- | --- | --- | ---: | --- | --- |\n| House | asset | Home | | 100 | | house |\n";
	// By category alone.
	assert.equal(toSnapshot("a.md", { category: "finance-budget", period: "2026-12" }, BUDGET)?.kind, "budget");
	assert.equal(toSnapshot("a.md", { category: "finance-balance", date: "2026-12-01" }, balance)?.kind, "balance");
	// The category wins over a finance property that disagrees.
	assert.equal(toSnapshot("a.md", { category: "finance-balance", finance: "budget", date: "2026-12-01" }, balance)?.kind, "balance");
	// A note without one of our categories still counts through finance.
	assert.equal(toSnapshot("a.md", { category: "source", finance: "budget", period: "2026-12" }, BUDGET)?.kind, "budget");
	assert.equal(toSnapshot("a.md", { finance: "budget", period: "2026-12" }, BUDGET)?.kind, "budget");
	// Neither: not a snapshot, wherever it lives.
	assert.equal(toSnapshot("dossiers/maandlasten/a.md", { type: "event", category: "maandafsluiting" }, BUDGET), null);
	// A series is known by its category too; a snapshot category is no series.
	const series = "# Mortgage\n\n| Date | Amount |\n| --- | ---: |\n| 2026-01-01 | 100 |\n";
	assert.equal(toSeries("m.md", { category: "finance-series", key: "mortgage" }, series)?.points.length, 1);
	assert.equal(toSeries("m.md", { category: "finance-budget", key: "mortgage" }, series), null);
	assert.equal(financeOf({ category: "maandafsluiting", finance: "bank" }), "bank");
	assert.equal(kindInText("---\ncategory: finance-balance\n---\n"), "balance");
	assert.equal(kindInText("---\ncategory: finance-balance\nfinance: budget\n---\n"), "balance");
	assert.equal(kindInText("---\ncategory: source\nfinance: budget\n---\n"), "budget");
});

test("net worth is measured from the turn of the year, or the first balance in it", () => {
	const at = (date: string) => {
		const s = toSnapshot(`${date}.md`, { finance: "balance", date, status: "actual" }, "| Position | Type | Amount |\n| --- | --- | ---: |\n| Savings | asset | 1 |\n");
		assert.ok(s);
		return s;
	};
	const [old, turn, spring, end] = ["2024-06-01", "2025-12-30", "2026-04-18", "2026-12-14"].map(at);
	assert.equal(yearStart(end, [old, turn, spring, end])?.at, "2025-12-30");
	assert.equal(yearStart(end, [old, spring, end])?.at, "2026-04-18");
	// Nothing to measure from: the first one of its year, with only a much older one before it.
	assert.equal(yearStart(spring, [old, spring, end]), null);
});
