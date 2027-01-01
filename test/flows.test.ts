// Every amount and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { budgetActual, resultFrom, resultOf, toBankMonth } from "../src/bank.ts";
import { checkState, effectsOf, flowOf, labelGaps, monthFlow, needsSplit, sourceParts, yearFlow, yearSpan, yearsOf, type Flow } from "../src/flows.ts";
import { budgetTotals, byUnit, comparedWith, compareRows, DEFAULT_CATEGORIES, forecastsOf, laterWith, linesFor, linesIn, linesOf, newTable, parseLines, priorLines, repaymentOf, stepOf, toSnapshot, totalProperties, withMonth, writeLines, type Line, type Snapshot } from "../src/model.ts";

const RULES = DEFAULT_CATEGORIES;
const line = (key: string, category: string, cents: number, extra: Partial<Line> = {}): Line => ({ key, label: key, category, type: "asset", owner: "", cents, note: "", cells: [], ...extra });
const snap = (at: string, lines: Line[], extra: Partial<Snapshot> = {}): Snapshot => ({ path: `${at}.md`, kind: "budget", name: at, at, status: "actual", partial: false, lines, problems: [], ...extra });

const HOUSEHOLD = [
	line("salary", "Income", 500000),
	line("mortgage", "Housing", 120000, { sort: "Mortgage", leeway: "fixed", interest: 70000, repayment: 50000 }),
	line("streaming", "Subscriptions", 2000, { leeway: "cancellable" }),
	line("groceries", "Living", 80000, { leeway: "target" }),
	line("clothes", "Children", 10000, { leeway: "deferrable" }),
	line("fund", "Savings", 25000),
	line("extra-repayment", "Debts", 15000, { leeway: "wealth" }),
	line("upkeep-home", "Housing", 20000, { sort: "Upkeep" }),
	line("wear-car", "Transport", 15000, { sort: "Afschrijving" }),
];

/** Every way the three perspectives have to agree. */
function reconciles(flow: Flow): void {
	assert.equal(flow.free, flow.income - flow.fixed - flow.living - flow.later - flow.saving);
	assert.equal(flow.toWealth, flow.free + flow.repayment + flow.saving);
	assert.equal(flow.costs, flow.costFixed + flow.costLiving + flow.costLater + flow.costReserve);
	// What the month earns beyond its costs is what it adds to wealth, less the wear nobody paid for.
	assert.equal(flow.income - flow.costs, flow.toWealth - flow.reserve);
}

test("a month in steps: after fixed costs, after living, free", () => {
	const flow = flowOf(effectsOf(HOUSEHOLD, RULES));
	assert.equal(flow.fixed, 122000);
	assert.equal(flow.afterFixed, 378000);
	assert.equal(flow.afterLiving, 298000);
	assert.equal(flow.later, 10000);
	assert.equal(flow.saving, 40000);
	assert.equal(flow.free, 248000);
	assert.equal(flow.repayment, 50000);
	assert.equal(flow.toWealth, 338000);
	// 700 interest, 20 streaming, 800 groceries, 100 clothes, 200 upkeep and 150 wear; no repayment, no savings.
	assert.equal(flow.costs, 197000);
	reconciles(flow);
	// The totals in the note tell the same story.
	const totals = budgetTotals(HOUSEHOLD, RULES);
	assert.equal(totals.left, flow.free);
	assert.equal(totals.free, flow.free + flow.living);
	assert.equal(totalProperties("budget", HOUSEHOLD, RULES).expenses, 1320);
});

test("upkeep reaches the bank once paid and never counts twice", () => {
	const boiler = line("boiler", "Housing", 90000, { sort: "onderhoud", paid: true, once: true });
	// With an amount set aside, that is the cost and the payment only leaves the bank.
	const both = flowOf(effectsOf([...HOUSEHOLD, boiler], RULES));
	assert.equal(both.costs, 197000);
	assert.equal(both.free, 248000 - 90000);
	assert.equal(both.reserve, 35000 - 90000);
	reconciles(both);
	// Without one, the payment is the cost.
	const alone = flowOf(effectsOf([line("salary", "Income", 500000), boiler], RULES));
	assert.deepEqual([alone.costs, alone.free, alone.reserve], [90000, 410000, 0]);
	reconciles(alone);
	// Wear set aside says nothing about upkeep.
	const wear = flowOf(effectsOf([boiler, line("wear", "Transport", 100, { sort: "depreciation" })], RULES));
	assert.equal(wear.costs, 90100);
	reconciles(wear);
});

test("a one-off counts only in the first month of its snapshot", () => {
	const feb = snap("2027-02", [line("salary", "Income", 300000), line("bonus", "Income", 200000, { once: true }), line("rent", "Housing", 100000)]);
	const all = [snap("2027-01", [line("salary", "Income", 300000), line("rent", "Housing", 100000)]), feb];
	const month = (m: string) => monthFlow(all, m, RULES);
	assert.deepEqual(["2027-01", "2027-02", "2027-03"].map((m) => month(m)?.income), [300000, 500000, 300000]);
	assert.equal(month("2027-02")?.oneOff, 200000);
	assert.equal(month("2026-12"), null);
	assert.deepEqual(linesIn(feb, "2027-04").map((l) => l.key), ["salary", "rent"]);
	// Next to the bank, a later month does not expect the bonus either, nor upkeep that was not paid.
	const bank = toBankMonth("b.md", { finance: "bank", period: "2027-03" }, "| Line | Category | Amount | Note | Key |\n| --- | --- | --- | --- | --- |\n| Pay | Income | 3000 | | salary |\n");
	assert.ok(bank);
	const upkeep = snap("2027-02", [...feb.lines, line("upkeep", "Housing", 5000, { sort: "upkeep" })]);
	assert.deepEqual(budgetActual(bank, [upkeep], RULES).rows.flatMap((r) => r.keys.map((k) => k.key)), ["salary", "rent"]);
});

test("the year is the sum of its months", () => {
	const jan = snap("2027-01", HOUSEHOLD);
	const mar = snap("2027-03", [...HOUSEHOLD, line("bonus", "Income", 200000, { once: true }), line("double-rent", "Housing", 400000)]);
	const year = yearFlow([jan, mar], "2027", RULES);
	assert.equal(year.counted, 12);
	const flows = year.months.map((m) => m.flow);
	for (const key of Object.keys(year.sum) as (keyof Flow)[]) assert.equal(year.sum[key], flows.reduce((t, f) => t + (f?.[key] ?? 0), 0), key);
	assert.equal(year.sum.income, 12 * 500000 + 200000);
	assert.equal(year.sum.afterLiving, 2 * 298000 + 200000 + 10 * (298000 - 400000));
	reconciles(year.sum);
	for (const flow of flows) if (flow) reconciles(flow);
	// Months without a snapshot are left out, not counted as nothing spent.
	const before = yearFlow([snap("2026-11", HOUSEHOLD)], "2026", RULES);
	assert.equal(before.counted, 2);
	assert.equal(before.sum.free, 2 * 248000);
	assert.equal(before.months[0].flow, null);
	assert.deepEqual(yearsOf([snap("2025-11", []), jan], "2026-05-01"), ["2025", "2026", "2027"]);
	assert.deepEqual(yearsOf([], "2026-05-01"), []);
});

test("an old note reads as before, counts as before and is not rewritten", () => {
	const old = "---\nfinance: budget\nperiod: 2026-12\n---\n# December\n\n| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n| Salary | Income | 3200.00 |  | salary |\n| Rent | Housing | 1250.00 |  | rent |\n| Fund | Savings | 300.00 |  | fund |\n| Food | Living | 800 |  | food |\n";
	const read = toSnapshot("d.md", { finance: "budget", period: "2026-12" }, old);
	assert.ok(read);
	assert.deepEqual(read.problems, []);
	assert.equal(writeLines(old, "budget", read.lines), old);
	const flow = flowOf(effectsOf(read.lines, RULES));
	assert.deepEqual([flow.afterFixed, flow.afterLiving, flow.free, flow.costs], [195000, 115000, 85000, 205000]);
	reconciles(flow);
	// What is missing can be counted, so it can be shown. Income and savings need no leeway.
	assert.deepEqual(labelGaps(read.lines, RULES, "2026-12-31"), { lines: 4, leeway: 2, source: 4, unchecked: 4, stale: 0, split: 0 });
	// Changing an amount adds no columns; the first label adds only its own.
	assert.equal(writeLines(old, "budget", read.lines.map((l) => (l.key === "rent" ? { ...l, cents: 130000 } : l))), old.replace("1250.00", "1300.00"));
	const labelled = writeLines(old, "budget", read.lines.map((l) => (l.key === "rent" ? { ...l, leeway: "fixed" as const } : l)));
	assert.ok(labelled.includes("| Line | Category | Amount | Note | Key | Leeway |\n"));
	assert.ok(labelled.includes("| Rent | Housing | 1250.00 |  | rent | fixed |\n"));
	assert.equal(parseLines(labelled, "budget").lines.find((l) => l.key === "rent")?.leeway, "fixed");
});

const LABELLED = `| Post | Rubriek | Bedrag | Soort | Speelruimte | Bron | Gecontroleerd | Eenmalig | Betaald | Rente | Aflossing | Key |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- | ---: | ---: | --- |
| Hypotheek | Housing | 1.000,00 | Hypotheek | ligt vast | [[offerte]] | 31-12-2026 |  |  | 600 |  | hypotheek |
| Bonus | Income | 500 | Bonus |  | brief |  | ja | nee |  |  | bonus |
| Bank | Living | 40 | spullen | misschien | | gisteren | | | | | bank |
| Lening | Debts | 100 | Loan | vast | | | | | 80 | 90 | lening |
`;

test("labels read in Dutch or English and keep the words of the note", () => {
	const { lines, problems } = parseLines(LABELLED, "budget");
	const [mortgage, bonus, sofa, loan] = lines;
	assert.deepEqual([mortgage.sort, mortgage.leeway, mortgage.origin, mortgage.checked, mortgage.once, mortgage.interest, mortgage.repayment], ["Hypotheek", "fixed", "[[offerte]]", "2026-12-31", false, 60000, null]);
	assert.equal(repaymentOf(mortgage), 40000);
	assert.deepEqual([bonus.once, bonus.paid], [true, false]);
	assert.deepEqual([sofa.leeway, sofa.checked], [null, ""]);
	// Parts larger than the whole: said, and counted as a cost.
	assert.equal(repaymentOf(loan), 0);
	assert.equal(problems.length, 3);
	const out = writeLines(LABELLED, "budget", lines.map((l) => (l.key === "bank" ? { ...l, cents: 5000 } : l)));
	for (const kept of ["| 1.000,00 | Hypotheek | ligt vast | [[offerte]] | 31-12-2026 |", "| ja | nee |", "| misschien |", "| gisteren |", "| 50.00 |"]) assert.ok(out.includes(kept), kept);
	// A copy into a new note keeps every label that was understood.
	const copy = parseLines(newTable("budget", lines), "budget").lines;
	assert.deepEqual(copy.map((l) => [l.sort, l.leeway, l.origin, l.checked, l.once, l.interest]), lines.map((l) => [l.sort, l.leeway, l.origin, l.checked, l.once, l.interest]));
});

test("the category decides what a line is, the leeway refines it", () => {
	const step = (category: string, extra: Partial<Line> = {}) => stepOf(line("x", category, 1, extra), RULES);
	assert.equal(step("Housing"), "fixed");
	assert.equal(step("Housing", { leeway: "target" }), "living");
	assert.equal(step("Living", { leeway: "cancellable" }), "living");
	assert.equal(step("Living", { leeway: "deferrable" }), "later");
	assert.equal(step("Debts", { leeway: "wealth" }), "saving");
	assert.equal(step("Income", { leeway: "wealth", sort: "upkeep" }), "income");
	assert.equal(step("Savings", { sort: "upkeep" }), "saving");
	// Taking money from savings is a negative deposit: more to spend, less wealth, no income.
	const flow = flowOf(effectsOf([line("from-savings", "Savings", -30000), line("rent", "Housing", 30000)], RULES));
	assert.deepEqual([flow.income, flow.free, flow.toWealth, flow.costs], [0, 0, -30000, 30000]);
	reconciles(flow);
});

test("an amount is up to date for half a year", () => {
	const state = (checked: string, today: string) => checkState(line("x", "Housing", 1, { checked }), today);
	assert.equal(state("2026-06-30", "2026-12-31"), "current");
	assert.equal(state("2026-06-29", "2026-12-31"), "stale");
	assert.equal(state("2026-02-28", "2026-08-31"), "current");
	assert.equal(state("", "2026-12-31"), "unchecked");
	assert.equal(state("2027-01-01", "2026-12-31"), "unchecked");
});

test("a source shows its notes and web addresses as links", () => {
	assert.deepEqual(sourceParts("Letter [[dossiers/bank/offer|the offer]] and https://example.org/x, page 2"), [
		{ text: "Letter " },
		{ text: "the offer", note: "dossiers/bank/offer" },
		{ text: " and " },
		{ text: "example.org/x", url: "https://example.org/x" },
		{ text: ", page 2" },
	]);
	assert.deepEqual(sourceParts("[[a/b]]"), [{ text: "b", note: "a/b" }]);
	assert.deepEqual(sourceParts(""), []);
});

test("a split payment keeps its interest as a cost, whatever its leeway or category", () => {
	for (const extra of [{ leeway: "wealth" as const }, {}]) {
		const flow = flowOf(effectsOf([line("mortgage", extra.leeway ? "Housing" : "Savings", 124000, { sort: "Mortgage", interest: 72000, repayment: 52000, ...extra })], RULES));
		assert.deepEqual([flow.costs, flow.repayment, flow.saving], [72000, 52000, 0]);
		reconciles(flow);
	}
	// An own column with the rate of a savings account changes nothing.
	assert.equal(stepOf(line("buffer", "Savings", 25000, { interest: 250 }), RULES), "saving");
	// A payment that is all repayment builds wealth.
	assert.equal(stepOf(line("extra", "Debts", 5000, { sort: "Loan", leeway: "wealth", repayment: 5000 }), RULES), "saving");
	assert.equal(needsSplit(line("loan", "Debts", 5000, { sort: "Loan" }), RULES), true);
	assert.equal(needsSplit(line("received", "Income", 5000, { sort: "Loan" }), RULES), false);
});

test("nothing set aside leaves a payment for upkeep a cost", () => {
	const flow = flowOf(effectsOf([line("aside", "Housing", 0, { sort: "Upkeep" }), line("roof", "Housing", 90000, { sort: "Upkeep", paid: true })], RULES));
	assert.deepEqual([flow.costs, flow.reserve], [90000, 0]);
	reconciles(flow);
});

test("a one-off counts in a comparison only with the month right after it", () => {
	const january = snap("2027-01", [line("salary", "Income", 300000), line("bonus", "Income", 200000, { once: true })]);
	const income = (at: string) => budgetTotals(priorLines(january, snap(at, [])), RULES).income;
	assert.deepEqual([income("2027-01"), income("2027-02"), income("2027-03")], [500000, 500000, 300000]);
});

test("a new column leaves cells past the last header where they are", () => {
	const text = "| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n| Rent | Housing | 1000.00 |  | rent | extra | more |\n| Gym | Health | 20.00 |  | gym |\n";
	const { lines } = parseLines(text, "budget");
	const written = writeLines(text, "budget", lines.map((l) => (l.key === "gym" ? { ...l, leeway: "cancellable" as const } : l)));
	assert.match(written, /\| rent \| {2}\| extra \| more \|/);
	assert.equal(parseLines(written, "budget").lines[0].leeway ?? "", "");
});

test("a line that stopped counts until the month before", () => {
	const gym = line("gym", "Health", 3000, { stopped: "2027-03" });
	const january = snap("2027-01", [line("salary", "Income", 300000), gym]);
	const costs = (month: string) => monthFlow([january], month, RULES)?.costs;
	assert.deepEqual([costs("2027-01"), costs("2027-02"), costs("2027-03"), costs("2027-12")], [3000, 3000, 0, 0]);
	// The year adds up what was paid.
	assert.equal(yearFlow([january], "2027", RULES).sum.costs, 6000);
	// Stopped in the snapshot's first month: it stays in the note and counts nowhere.
	assert.deepEqual(linesIn(snap("2027-03", [gym]), "2027-03"), []);
});

test("home and stop month are optional columns, in English and Dutch", () => {
	const dutch = "| Line | Category | Amount | Note | Key | Woning | Gestopt |\n| --- | --- | ---: | --- | --- | --- | --- |\n| Rent | Housing | 1000.00 |  | rent | Old street | 02-2027 |\n| Gas | Housing | 90.00 |  | gas | New street | soon |\n";
	const { lines, problems } = parseLines(dutch, "budget");
	assert.deepEqual([lines[0].unit, lines[0].stopped, lines[1].stopped], ["Old street", "2027-02", ""]);
	assert.equal(problems.length, 1);
	assert.equal(writeLines(dutch, "budget", lines), dutch);
	const old = "| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n| Rent | Housing | 1000.00 |  | rent |\n";
	const written = writeLines(old, "budget", parseLines(old, "budget").lines.map((l) => ({ ...l, unit: "Old street", stopped: "2027-04" })));
	assert.match(written, /\| For \| Stopped \|/);
	assert.deepEqual(parseLines(written, "budget").lines.map((l) => [l.unit, l.stopped]), [["Old street", "2027-04"]]);
});

test("lines per home, those without one last", () => {
	const groups = byUnit([line("a", "Housing", 1), line("b", "Housing", 2, { unit: "New street" }), line("c", "Housing", 3, { unit: "new street" }), line("d", "Housing", 4, { unit: "Old street" })]);
	assert.deepEqual(groups.map((g) => [g.unit, g.lines.map((l) => l.key)]), [["New street", ["b", "c"]], ["Old street", ["d"]], ["", ["a"]]]);
});

test("a change from here on reaches later projections with the same line, by key and name", () => {
	const gym = line("gym", "Health", 3000);
	const from = snap("2027-01", [gym]);
	const all = [from, snap("2026-12", [gym]), snap("2027-02", [gym], { status: "projection" }), snap("2027-03", [{ ...gym, label: "Another gym" }], { status: "projection" }), snap("2027-04", [gym]), snap("2027-05", [gym], { status: "scenario" }), snap("2027-06", [gym], { status: "projection" })];
	assert.deepEqual(laterWith(from, gym, all).map((s) => s.at), ["2027-02", "2027-06"]);
	assert.deepEqual(laterWith({ ...from, status: "scenario" }, gym, all), []);
});

test("a line takes part in a month or not", () => {
	const gym = line("gym", "Health", 3000);
	const january = snap("2027-01", [line("salary", "Income", 300000), withMonth(gym, "2027-02", false)]);
	const costs = (month: string) => monthFlow([january], month, RULES)?.costs;
	assert.deepEqual([costs("2027-01"), costs("2027-02"), costs("2027-03")], [3000, 0, 3000]);
	// It stays in sight, and switching it on again leaves nothing behind.
	assert.equal(linesOf(january, "2027-02").length, 2);
	assert.equal(withMonth(january.lines[1], "2027-02", true).skipped, "");
	// Switched on after a stop: it goes on from there, and the months it was stopped stay off.
	const back = withMonth({ ...gym, stopped: "2027-02" }, "2027-04", true);
	assert.deepEqual([back.stopped, back.skipped], ["", "2027-02, 2027-03"]);
});

test("skipped months are an optional column", () => {
	const old = "| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n| Rent | Housing | 1000.00 |  | rent |\n";
	const lines = parseLines(old, "budget").lines;
	assert.equal(writeLines(old, "budget", lines), old);
	const written = writeLines(old, "budget", lines.map((l) => withMonth(withMonth(l, "2027-06", false), "2027-02", false)));
	assert.match(written, /\| Skipped \|/);
	assert.equal(parseLines(written, "budget").lines[0].skipped, "2027-02, 2027-06");
	const odd = "| Line | Category | Amount | Note | Key | Overgeslagen |\n| --- | --- | ---: | --- | --- | --- |\n| Rent | Housing | 1000.00 |  | rent | 02-2027; later |\n";
	const read = parseLines(odd, "budget");
	assert.equal(read.lines[0].skipped, "2027-02");
	assert.equal(read.problems.length, 1);
	assert.equal(writeLines(odd, "budget", read.lines), odd);
});

test("a copy for the same month has every line, one for a later month leaves one-offs and stopped lines behind", () => {
	const from = snap("2027-01", [line("salary", "Income", 300000), line("bonus", "Income", 1, { once: true }), line("gym", "Health", 1, { stopped: "2027-03" }), line("pool", "Health", 1, { skipped: "2027-03" })]);
	const keys = (at: string) => linesFor(from, at).map((l) => l.key);
	assert.deepEqual(keys("2027-01"), ["salary", "bonus", "gym", "pool"]);
	assert.deepEqual(keys("2027-02"), ["salary", "gym", "pool"]);
	assert.deepEqual(keys("2027-03"), ["salary", "pool"]);
});

test("a month has one forecast that counts and any number next to it", () => {
	const january = snap("2027-01", [], { status: "projection" });
	const february = snap("2027-02", [], { status: "projection" });
	const what = snap("2027-02", [], { status: "scenario", path: "what-if.md" });
	const early = snap("2027-03", [], { status: "scenario", path: "early.md" });
	const names = (month: string) => {
		const { counts, others } = forecastsOf([january, february, what, early], month);
		return [counts?.path, others.map((s) => s.path)];
	};
	assert.deepEqual(names("2027-02"), ["2027-02.md", ["what-if.md"]]);
	// Nothing was made for March itself: February carries on, with the scenario next to it.
	assert.deepEqual(names("2027-03"), ["2027-02.md", ["early.md"]]);
	assert.deepEqual(names("2026-12"), [undefined, []]);
});

test("months with only a scenario or a bank month have a year", () => {
	assert.deepEqual(yearSpan(["2028-02", "", "2026-11"], "2027-01-10"), ["2026", "2027", "2028"]);
	assert.deepEqual(yearSpan([], "2027-01-10"), []);
});

test("what was really left, next to the forecast", () => {
	const table = "| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n| Salary | Income | 3000.00 |  | salary |\n| Rent | Housing | 1000.00 |  | rent |\n| Shop | Living | 500.00 |  |  |\n";
	const left = (properties: object, text: string) => {
		const month = toBankMonth("b.md", { finance: "bank", period: "2027-01", ...properties }, text);
		assert.ok(month);
		return resultOf(month, budgetActual(month, [], RULES), RULES);
	};
	assert.deepEqual(left({}, table), { income: 300000, out: 150000, fixed: 100000, afterFixed: 200000, left: 150000 });
	assert.deepEqual(left({ inflow: 10, spent: 4 }, ""), { income: 1000, out: 400, fixed: null, afterFixed: null, left: 600 });
	assert.equal(left({}, ""), null);
});

test("a column with the same name on assets and debts leaves their lines alone", () => {
	const loan = line("loan", "Loans", 50000, { type: "debt", stopped: "2026-10", once: true, skipped: "2026-12" });
	const balance = snap("2026-12-31", [loan], { kind: "balance" });
	assert.equal(compareRows([balance]).length, 1);
	assert.equal(linesFor(balance, "2027-01-31").length, 1);
});

test("a carried-on month is compared with the month before, a scenario with the forecast", () => {
	const lines = [line("salary", "Income", 300000), withMonth(line("gym", "Health", 3000), "2027-03", false), line("bonus", "Income", 120000, { once: true })];
	const january = snap("2027-01", lines, { status: "projection" });
	const what = snap("2027-03", lines, { status: "scenario", path: "what-if.md" });
	const keys = (shown: Snapshot, month: string) => {
		const found = comparedWith(shown, month, [january, what]);
		return found && [found.month, found.lines.map((l) => l.key)];
	};
	assert.deepEqual(keys(january, "2027-02"), ["2027-01", ["salary", "gym", "bonus"]]);
	assert.deepEqual(keys(january, "2027-03"), ["2027-02", ["salary", "gym"]]);
	assert.deepEqual(keys(january, "2027-04"), ["2027-03", ["salary"]]);
	assert.deepEqual(keys(what, "2027-03"), ["2027-03", ["salary"]]);
	assert.equal(keys(january, "2027-01"), null);
});

test("what could not be read among the skipped months stays in the note", () => {
	const text = "| Line | Category | Amount | Note | Key | Skipped |\n| --- | --- | ---: | --- | --- | --- |\n| Rent | Housing | 1000.00 |  | rent | 2027-02, summer |\n";
	const lines = parseLines(text, "budget").lines.map((l) => withMonth(l, "2027-04", false));
	assert.match(writeLines(text, "budget", lines), /\| 2027-02, 2027-04, summer \|/);
});

test("after fixed costs, forecast and actual count a line in the same place", () => {
	const budget = snap("2027-01", [line("salary", "Income", 300000), line("rent", "Housing", 100000), line("food", "Health", 20000, { leeway: "target" }), line("sofa", "Housing", 5000, { leeway: "deferrable" }), line("shop", "Living", 50000, { stopped: "2027-01" }), line("fund", "Savings", 10000)]);
	const table = "| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n| Salary | Income | 3000.00 |  | salary |\n| Rent | Housing | 1010.00 |  | rent |\n| Food | Health | 250.00 |  | food |\n| Fine | Housing | 40.00 |  |  |\n| Shop | Living | 500.00 |  |  |\n";
	const month = toBankMonth("b.md", { finance: "bank", period: "2027-01" }, table);
	assert.ok(month);
	const compared = budgetActual(month, [budget], RULES);
	assert.equal(resultFrom(compared, "budget", RULES).afterFixed, flowOf(effectsOf(linesIn(budget, "2027-01"), RULES)).afterFixed);
	assert.equal(resultFrom(compared, "budget", RULES).left, flowOf(effectsOf(linesIn(budget, "2027-01"), RULES)).free);
	assert.equal(resultOf(month, compared, RULES)?.afterFixed, 300000 - 101000 - 4000);
});

test("a bank line follows the forecast of its category, also when that line skips the month", () => {
	const actual = (budget: Snapshot, period: string, rows: string) => {
		const month = toBankMonth("b.md", { finance: "bank", period }, `| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n| Salary | Income | 3000.00 |  | salary |\n${rows}`);
		assert.ok(month);
		return resultOf(month, budgetActual(month, [budget], RULES), RULES);
	};
	const food = line("food", "Health", 60000, { leeway: "target" });
	const base = [line("salary", "Income", 300000), line("rent", "Housing", 100000)];
	// Without a key: with the one place its category has.
	assert.equal(actual(snap("2027-01", [...base, food]), "2027-01", "| Shop | Health | 600.00 |  |  |\n")?.fixed, 0);
	// Two places in the category: nobody knows, so it is a fixed cost.
	assert.equal(actual(snap("2027-01", [...base, food, line("care", "Health", 10000)]), "2027-01", "| Shop | Health | 600.00 |  |  |\n")?.fixed, 60000);
	// The line stopped, or was a one-off of the month before, but was paid all the same.
	assert.equal(actual(snap("2027-01", [...base, { ...food, stopped: "2027-01" }]), "2027-01", "| Shop | Health | 600.00 |  | food |\n")?.fixed, 0);
	assert.equal(actual(snap("2027-01", [...base, line("sofa", "Housing", 80000, { leeway: "deferrable", once: true })]), "2027-02", "| Sofa | Housing | 800.00 |  | sofa |\n")?.fixed, 0);
	// Without a key only the lines of the month count: not one that stopped, nor an old one-off.
	assert.equal(actual(snap("2027-01", [...base, food, line("box", "Health", 8000, { stopped: "2027-02" })]), "2027-02", "| Shop | Health | 600.00 |  |  |\n")?.fixed, 0);
	assert.equal(actual(snap("2027-01", [...base, line("tyres", "Transport", 40000, { leeway: "deferrable", once: true })]), "2027-02", "| Tax | Transport | 250.00 |  |  |\n")?.fixed, 25000);
	// The target is switched off this month and bought without a key.
	assert.equal(actual(snap("2027-01", [...base, { ...food, skipped: "2027-01" }]), "2027-01", "| Shop | Health | 600.00 |  |  |\n")?.fixed, 0);
	// Upkeep that reached the bank is a cost that was paid, whatever else its category holds.
	assert.equal(actual(snap("2027-01", [...base, line("fuel", "Transport", 15000, { leeway: "target" }), line("car", "Transport", 5000, { sort: "Upkeep" })]), "2027-01", "| Garage | Transport | 500.00 |  | car |\n")?.fixed, 50000);
});
