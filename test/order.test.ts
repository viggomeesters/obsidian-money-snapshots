// Every amount and name here is invented.
import assert from "node:assert/strict";
import { test } from "node:test";
import { byUnit, type Line, type Snapshot } from "../src/model.ts";
import { inOrder, rowsInOrder } from "../src/order.ts";

const line = (key: string, extra: Partial<Line> = {}): Line => ({ key, label: key, category: "Housing", type: "asset", owner: "", cents: 100, note: "", cells: [], ...extra });
const keys = (lines: Line[]) => lines.map((l) => l.key);

test("a home starts with what you live in, then what runs through it, then taxes and insurance", () => {
	const lines = [line("council", { sort: "Tax" }), line("garden"), line("home-cover", { sort: "Insurance" }), line("fiber", { sort: "Internet" }), line("tap", { sort: "Water" }), line("loan", { sort: "Mortgage" }), line("power", { sort: "Energie" }), line("heat", { sort: "Energy" })];
	assert.deepEqual(keys(inOrder(lines)), ["loan", "power", "heat", "tap", "fiber", "council", "home-cover", "garden"]);
});

test("lines of one type stand together, by person, provider and name", () => {
	const lines = [
		line("b.example", { sort: "Domain" }),
		line("sim-sam", { sort: "Mobile", owner: "Sam", provider: "Ringo" }),
		line("club", { sort: "Membership" }),
		line("a.example", { sort: "Domain" }),
		line("sim-robin", { sort: "Mobile", owner: "Robin", provider: "Ringo" }),
	];
	assert.deepEqual(keys(inOrder(lines)), ["sim-robin", "sim-sam", "a.example", "b.example", "club"]);
});

test("a refund per home stands together, in the order of the homes", () => {
	const lines = [line("care", { sort: "Daycare" }), line("new", { sort: "Deduction bridge", unit: "Lake street" }), line("old", { sort: "Deduction old flat", unit: "Old flat" }), line("child", { sort: "Child benefit" })];
	assert.deepEqual(keys(inOrder(lines, ["old flat", "lake street"])), ["child", "care", "old", "new"]);
});

test("the order does not depend on the note, and the note's lines stay as they are", () => {
	const lines = [line("c"), line("a"), line("b")];
	assert.deepEqual(keys(inOrder(lines)), keys(inOrder([...lines].reverse())));
	assert.deepEqual(keys(lines), ["c", "a", "b"]);
});

test("snapshots side by side follow the same order, also for a line that came later", () => {
	const snap = (at: string, lines: Line[]): Snapshot => ({ path: at, kind: "budget", name: at, at, status: "actual", partial: false, lines, problems: [] });
	const snapshots = [snap("2027-01", [line("tap", { sort: "Water" })]), snap("2027-02", [line("tap", { sort: "Water" }), line("loan", { sort: "Mortgage" })])];
	const rows = ["tap", "loan"].map((key) => ({ key, label: key, category: "Housing", type: "asset" as const, cents: [1, 2] }));
	assert.deepEqual(rowsInOrder(rows, snapshots, []).map((r) => r.key), ["loan", "tap"]);
});

test("longer types and compounds find their place too", () => {
	const lines = ["Garden", "Home insurance", "Zorgverzekering", "Property tax", "Wegenbelasting", "Syntax course", "Water"].map((sort) => line(sort, { sort }));
	assert.deepEqual(keys(inOrder(lines)), ["Water", "Property tax", "Wegenbelasting", "Home insurance", "Zorgverzekering", "Garden", "Syntax course"]);
});

test("homes stand in one order, whatever this month's note says first", () => {
	const lines = [line("a", { unit: "Lake street" }), line("b"), line("c", { unit: "Old flat" })];
	assert.deepEqual(byUnit(lines, ["old flat", "lake street"]).map((g) => g.unit), ["Old flat", "Lake street", ""]);
});
