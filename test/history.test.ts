// Every amount and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { effectsOf, flowOf, monthFlow, yearFlow } from "../src/flows.ts";
import { historyOf, monthRows, ownersOf, spanOf, topicOf } from "../src/history.ts";
import { averaged, compareRows, DEFAULT_CATEGORIES, diffLines, dueMonths, linesIn, lineTitle, parseDue, parseLines, perMonth, shortName, writeLines, type Line, type Snapshot } from "../src/model.ts";

const line = (key: string, cents: number, extra: Partial<Line> = {}): Line => ({ key, label: key, category: "Housing", type: "asset", owner: "", cents, note: "", cells: [], ...extra });
const snap = (at: string, lines: Line[], extra: Partial<Snapshot> = {}): Snapshot => ({ path: `${at}.md`, kind: "budget", name: at, at, status: "actual", partial: false, lines, problems: [], ...extra });
const net = (provider: string, cents: number, extra: Partial<Line> = {}) => line("net", cents, { label: "Internet", sort: "Internet", provider, ...extra });
const short = (snapshots: Snapshot[], topic: Line, owner: string | null = null) => historyOf(snapshots, topicOf(topic), owner).map((s) => `${s.provider} ${s.from}..${s.to ?? "now"}: ${s.steps.map((c) => c.cents).join(", ")}`);

test("the columns for who, how often and when survive a round trip", () => {
	const note = ["| Post | Rubriek | Bedrag | Aanbieder | Rekening | Ritme | Betaald in | Key | Note |", "| --- | --- | ---: | --- | --- | --- | --- | --- | --- |", "| Kinderbijslag | Inkomen | 300.00 | Fonds | Samen | kwartaal | januari | benefit |  |", ""].join("\n");
	const { lines, problems } = parseLines(note);
	assert.deepEqual(problems, []);
	assert.deepEqual([lines[0].provider, lines[0].account, lines[0].every, lines[0].due], ["Fonds", "Samen", "quarter", "1"]);
	assert.equal(writeLines(note, "budget", lines), note);
	const changed = parseLines(writeLines(note, "budget", [{ ...lines[0], every: "year", due: "5" }])).lines[0];
	assert.deepEqual([changed.every, changed.due, changed.cents], ["year", "5", 30000]);
	// A note without these columns gets only the ones it needs.
	const plain = "| Line | Category | Amount |\n| --- | --- | ---: |\n| Web | Housing | 12.00 |\n";
	assert.match(writeLines(plain, "budget", [line("web", 1200, { every: "year" })]), /\| Every \|/);
	assert.doesNotMatch(writeLines(plain, "budget", [line("web", 1200)]), /Every|Due|Provider|Account/);
});

test("the months a line is paid in", () => {
	assert.equal(parseDue("10, 1 april 2027-07 nonsense 13"), "1, 4, 7, 10");
	assert.deepEqual(dueMonths(line("a", 1, { every: "quarter", due: "2" })), [2, 5, 8, 11]);
	assert.deepEqual(dueMonths(line("a", 1, { every: "half-year", due: "9" })), [3, 9]);
	assert.deepEqual(dueMonths(line("a", 1, { every: "year", due: "3" })), [3]);
	assert.equal(perMonth(line("a", 3000, { every: "quarter", due: "1" })), 1000);
	// Ten terms a year.
	assert.equal(perMonth(line("a", 1200, { every: "year", due: "1, 2, 3, 4, 5, 6, 7, 8, 9, 10" })), 1000);
});

test("a yearly payment leaves the bank in its month and costs a twelfth of it every month", () => {
	const snapshots = [snap("2027-01", [line("pay", 300000, { category: "Income" }), line("club", 12000, { every: "year", due: "5" })])];
	const pays = (month: string) => linesIn(snapshots[0], month).find((l) => l.key === "club")?.cents;
	assert.deepEqual([pays("2027-04"), pays("2027-05")], [0, 12000]);
	const left = (month: string) => monthFlow(snapshots, month, DEFAULT_CATEGORIES)?.afterFixed;
	assert.deepEqual([left("2027-04"), left("2027-05")], [300000, 288000]);
	for (const month of ["2027-04", "2027-05"]) assert.equal(monthFlow(snapshots, month, DEFAULT_CATEGORIES)?.costs, 1000);
	const year = yearFlow(snapshots, "2027", DEFAULT_CATEGORIES);
	assert.equal(year.sum.afterFixed, 12 * 300000 - 12000);
	assert.equal(year.sum.costs, 12000);
	// Nobody knows the month: every month pays its share.
	const unknown = [snap("2027-01", [line("club", 12000, { every: "year" })])];
	assert.equal(linesIn(unknown[0], "2027-08")[0].cents, 1000);
});

test("a history runs over every provider of a type, also when the key changed", () => {
	const snapshots = [snap("2025-01", [net("Oldnet", 4000, { key: "old" })]), snap("2025-06", [net("Oldnet", 4200)]), snap("2026-01", [net("Newnet", 3500), line("rent", 90000)]), snap("2026-03", [net("Newnet", 3900)], { status: "projection" })];
	assert.deepEqual(short(snapshots, net("", 0)), ["Oldnet 2025-01..2025-12: 4000, 4200", "Newnet 2026-01..now: 3500, 3900"]);
	const spells = historyOf(snapshots, topicOf(net("", 0)));
	assert.deepEqual(spells[1].steps.map((s) => s.expected), [false, true]);
	assert.deepEqual(spanOf(spells, "2026-02-10"), { from: "2025-01", to: "2026-04" });
	assert.equal(spanOf([], "2026-02-10"), null);
});

test("a history leaves out what-ifs and follows a line without a type by its key", () => {
	const snapshots = [snap("2026-01", [line("gym", 2000)]), snap("2026-02", [line("gym", 9900)], { status: "scenario" }), snap("2026-03", [line("gym", 2500), line("rent", 5)])];
	assert.deepEqual(short(snapshots, line("gym", 0)), [" 2026-01..now: 2000, 2500"]);
});

test("one person's salaries follow each other, apart from somebody else's", () => {
	const pay = (owner: string, provider: string, cents: number) => line(`pay-${owner}`, cents, { category: "Income", sort: "Salary", owner, provider });
	const snapshots = [snap("2026-01", [pay("Robin", "Acme", 300000), pay("Sam", "Zen", 200000)]), snap("2026-05", [pay("Robin", "Bolt", 320000), pay("Sam", "Zen", 210000)])];
	const topic = pay("Robin", "", 0);
	assert.deepEqual(ownersOf(snapshots, topicOf(topic)), ["Robin", "Sam"]);
	assert.deepEqual(short(snapshots, topic, "Robin"), ["Acme 2026-01..2026-04: 300000", "Bolt 2026-05..now: 320000"]);
	assert.equal(short(snapshots, topic).length, 3);
});

test("a snapshot that skips a line for a moment does not cut its history in two", () => {
	const skipped = [snap("2026-01", [net("Newnet", 3500)]), snap("2026-02", [line("total", 1)]), snap("2026-04", [net("Newnet", 3500)])];
	assert.deepEqual(short(skipped, net("", 0)), ["Newnet 2026-01..now: 3500"]);
	// Another provider in between, or a longer time away, is a real end.
	const between = [snap("2026-01", [net("Newnet", 3500)]), snap("2026-02", [net("Oldnet", 4000)]), snap("2026-03", [net("Newnet", 3600)])];
	assert.deepEqual(short(between, net("", 0)), ["Newnet 2026-01..2026-01: 3500", "Oldnet 2026-02..2026-02: 4000", "Newnet 2026-03..now: 3600"]);
	const away = [snap("2026-01", [net("Newnet", 3500)]), snap("2026-02", [line("total", 1)]), snap("2026-09", [net("Newnet", 3500)])];
	assert.equal(short(away, net("", 0)).length, 2);
	// An incomplete snapshot ends nothing.
	const partial = [snap("2026-01", [net("Newnet", 3500)]), snap("2026-02", [line("total", 1)], { partial: true })];
	assert.deepEqual(short(partial, net("", 0)), ["Newnet 2026-01..now: 3500"]);
});

test("a history goes on when a line first gets a home, and keeps two homes apart", () => {
	const snapshots = [snap("2026-01", [net("Newnet", 3500)]), snap("2026-02", [net("Newnet", 3500, { unit: "Elm" }), net("Newnet", 6000, { key: "net-oak", unit: "Oak" })]), snap("2026-03", [net("Newnet", 3600, { unit: "Oak" })])];
	const spells = historyOf(snapshots, topicOf(net("", 0)));
	assert.deepEqual(spells.map((s) => [s.unit, s.from, s.to]), [["Elm", "2026-01", "2026-02"], ["Oak", "2026-02", null]]);
});

test("names are short: the home is the heading and nothing is said twice", () => {
	assert.equal(shortName(line("a", 1, { label: "Elm · Water", unit: "Elm" })), "Water");
	assert.equal(shortName(line("a", 1, { label: "Elmwood club", unit: "Elm" })), "Elmwood club");
	assert.equal(lineTitle(net("Newnet", 1, { label: "Fiber 1000", owner: "Sam" })), "Newnet · Fiber 1000 · Sam");
	assert.equal(lineTitle(net("Newnet", 1, { label: "Newnet fiber" })), "Newnet fiber");
});

test("a history ends where the line stops and keeps a one-off to its month", () => {
	assert.deepEqual(short([snap("2026-01", [net("Oldnet", 5000, { stopped: "2026-03" })])], net("", 0)), ["Oldnet 2026-01..2026-02: 5000"]);
	assert.deepEqual(short([snap("2026-01", [net("Oldnet", 5000, { stopped: "2026-03" })]), snap("2026-10", [line("rent", 1)])], net("", 0)), ["Oldnet 2026-01..2026-02: 5000"]);
	assert.deepEqual(short([snap("2026-01", [net("Oldnet", 5000, { stopped: "2026-03" })]), snap("2026-05", [net("Oldnet", 6000)])], net("", 0)), ["Oldnet 2026-01..2026-02: 5000", "Oldnet 2026-05..now: 6000"]);
	assert.deepEqual(short([snap("2026-01", [line("bonus", 90000, { once: true })])], line("bonus", 0)), [" 2026-01..2026-01: 90000"]);
	assert.deepEqual(short([snap("2026-01", [net("Newnet", 3500, { skipped: "2026-01" })])], net("", 0)), ["Newnet 2026-02..now: 3500"]);
});

test("lines of one type without a provider stay apart, whatever the order of the rows", () => {
	const sub = (key: string, cents: number) => line(key, cents, { sort: "Subscription" });
	const snapshots = [snap("2026-01", [sub("gym", 3000), sub("films", 1500)]), snap("2026-02", [sub("films", 1500), sub("gym", 3000)]), snap("2026-03", [sub("films", 1700)])];
	assert.deepEqual(short(snapshots, sub("gym", 0)).sort(), [" 2026-01..2026-02: 3000", " 2026-01..now: 1500, 1700"]);
	// Two phone plans of one provider.
	const phone = (key: string, cents: number) => line(key, cents, { sort: "Phone", provider: "Callco" });
	assert.deepEqual(short([snap("2026-01", [phone("a", 1000), phone("b", 2000)]), snap("2026-02", [phone("b", 2000)])], phone("a", 0)), ["Callco 2026-01..2026-01: 1000", "Callco 2026-01..now: 2000"]);
});

test("a new home does not take the history of the line that is still there", () => {
	const snapshots = [snap("2026-01", [net("Newnet", 5000)]), snap("2026-04", [net("Newnet", 3000, { key: "flat", unit: "Flat" }), net("Newnet", 5000)])];
	assert.deepEqual(historyOf(snapshots, topicOf(net("", 0))).map((s) => [s.unit, s.from, s.steps.length]), [["", "2026-01", 1], ["Flat", "2026-04", 1]]);
});

test("amounts from before a person or type was filled in belong to the history", () => {
	const snapshots = [snap("2025-01", [line("pay", 250000)]), snap("2026-01", [line("pay", 300000, { sort: "Salary", owner: "Robin" })])];
	const topic = topicOf(line("pay", 0, { sort: "Salary" }));
	assert.deepEqual(ownersOf(snapshots, topic), ["Robin"]);
	assert.deepEqual(historyOf(snapshots, topic, "Robin").map((s) => s.steps.map((c) => c.cents)), [[250000, 300000]]);
});

test("when a bill is paid is no change between two snapshots", () => {
	const benefit = (at: string, status: Snapshot["status"] = "projection") => snap(at, [line("benefit", 28500, { every: "quarter", due: "1" })], { status });
	const [december, january, february] = [benefit("2026-12", "actual"), benefit("2027-01"), benefit("2027-02", "scenario")];
	assert.deepEqual(diffLines(linesIn(december, "2026-12"), linesIn(january, "2027-01")), []);
	const loan = linesIn(snap("2027-02", [line("loan", 300000, { every: "quarter", due: "1", sort: "Mortgage", interest: 180000, repayment: 120000, leeway: "wealth" })]), "2027-02");
	assert.equal(flowOf(effectsOf(averaged(loan), DEFAULT_CATEGORIES)).fixed, 100000);
	assert.deepEqual(compareRows([january, february])[0].cents, [9500, 9500]);
});

test("a title drops whole words only", () => {
	assert.equal(lineTitle(line("a", 1, { label: "Savings", provider: "ING" })), "ING · Savings");
	assert.equal(lineTitle(line("a", 1, { label: "Loan", provider: "Bank", owner: "Sam", sort: "Loan", type: "debt" })), "Bank · Loan · Sam");
});

test("a history reads month by month, with one empty row where nothing was noted", () => {
	const snapshots = [snap("2026-01", [net("Oldnet", 4000, { stopped: "2026-03" })]), snap("2026-06", [net("Newnet", 3500)]), snap("2026-07", [net("Newnet", 3600)])];
	const rows = monthRows(historyOf(snapshots, topicOf(net("", 0))), "2026-08").map((r) => [r.month, r.spell?.provider ?? "…", r.step?.cents ?? 0, r.delta]);
	assert.deepEqual(rows, [["2026-01", "Oldnet", 4000, 0], ["2026-02", "Oldnet", 4000, 0], ["2026-03", "…", 0, 0], ["2026-06", "Newnet", 3500, 0], ["2026-07", "Newnet", 3600, 100], ["2026-08", "Newnet", 3600, 0]]);
	assert.deepEqual(monthRows([], "2026-08"), []);
});

test("a history says nothing about months that were off or that nobody noted", () => {
	const rows = (snapshots: Snapshot[], until: string) => monthRows(historyOf(snapshots, topicOf(net("", 0))), until).map((r) => `${r.month} ${r.step?.cents ?? "…"}`);
	assert.deepEqual(rows([snap("2026-01", [net("Newnet", 3500, { skipped: "2026-03" })])], "2026-04"), ["2026-01 3500", "2026-02 3500", "2026-03 …", "2026-04 3500"]);
	const far = rows([snap("2020-01", [net("Newnet", 4000)]), snap("2024-01", [net("Newnet", 5000)])], "2024-01");
	assert.deepEqual([far.length, far[11], far[12], far[13]], [14, "2020-12 4000", "2021-01 …", "2024-01 5000"]);
});

test("a stop that is still ahead does not list a line twice", () => {
	const ends = net("Newnet", 3500, { stopped: "2026-05" });
	assert.deepEqual(short([snap("2026-01", [ends]), snap("2026-02", [ends], { partial: true })], net("", 0)), ["Newnet 2026-01..2026-04: 3500"]);
});
