// What was paid for one thing over the years, free of Obsidian: the internet
// with every provider, a salary with one employer after the other. Built from
// the budget snapshots; whole cents per month.
import { BUDGET_CARRY, hasStopped, monthsBetween, nextMonth, perMonth, shiftMonth, shortName, sortSnapshots, takesPart, type Line, type Snapshot } from "./model.ts";

/** A gap of at most this many months with one provider is a snapshot that did not list it, not an end. */
const SHORT_GAP = 3;

/** What a history is about: a type such as Internet, or one line by key when it has no type. */
export interface Topic {
	sort: string;
	key: string;
}

export interface Step {
	/** The first month with this amount, `YYYY-MM`. */
	at: string;
	/** Per month, also when it is paid per quarter or year. */
	cents: number;
	/** The product or contract then. */
	name: string;
	/** From a forecast: not there yet. */
	expected: boolean;
}

/** An unbroken time with one provider, for one person and one home. */
export interface Spell {
	id: string;
	provider: string;
	owner: string;
	unit: string;
	from: string;
	/** The last month; null while the last forecast still has it. */
	to: string | null;
	/** Single months it did not count in, `YYYY-MM`. */
	skipped: string[];
	/** Only the changes: a new amount or a new name. */
	steps: Step[];
}

export function topicOf(line: Line): Topic {
	return { sort: (line.sort ?? "").trim(), key: line.key };
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The snapshots a history reads: how it was and what is expected, also the incomplete ones, never a what-if. */
function sourcesOf(snapshots: Snapshot[]): Snapshot[] {
	const all = sortSnapshots(snapshots.filter((s) => s.kind === "budget" && s.at && s.status !== "scenario"));
	// Of two for one month the complete one, and then the last, says how it was; that is the one the month counts with.
	return all.filter((s, i) => !all.some((o, j) => o.at === s.at && o !== s && (o.partial === s.partial ? j > i : s.partial)));
}

interface Source {
	snapshot: Snapshot;
	lines: Line[];
}

/**
 * The lines of a topic per snapshot. A line from before types and persons were
 * filled in has none; it gets those the same line, by key, has later.
 */
function linesAbout(snapshots: Snapshot[], topic: Topic): Source[] {
	const sources = sourcesOf(snapshots);
	const keys = new Set([topic.key]);
	if (topic.sort) for (const s of sources) for (const l of s.lines) if (same(l.sort ?? "", topic.sort)) keys.add(l.key);
	const owners = new Map<string, string>();
	const found: Source[] = [];
	for (const snapshot of [...sources].reverse()) {
		const lines = snapshot.lines.filter((l) => (topic.sort && l.sort?.trim() ? same(l.sort, topic.sort) : topic.sort ? keys.has(l.key) : l.key === topic.key));
		for (const line of lines) if (line.owner) owners.set(line.key, line.owner);
		found.unshift({ snapshot, lines: lines.map((l) => ({ ...l, owner: l.owner || (owners.get(l.key) ?? "") })) });
	}
	return found;
}

/** The people a topic has lines for, in order of name; the empty name for lines that belong to nobody in particular. */
export function ownersOf(snapshots: Snapshot[], topic: Topic): string[] {
	const found = new Map<string, string>();
	for (const { lines } of linesAbout(snapshots, topic)) for (const l of lines) found.set(l.owner.toLowerCase(), l.owner);
	return [...found.values()].sort((a, b) => a.localeCompare(b));
}

/** A spell with what it takes to go on with it. */
interface Open extends Spell {
	key: string;
	lastSeen: string;
	once: boolean;
	/** It really ended, by its own stop month or because nobody noted anything for too long; when it comes back that is a new spell. */
	ended: boolean;
}

/** The first month from `at` in which a line takes part, before `end`; null when there is none. */
function startOf(line: Line, at: string, end: string | null): string | null {
	if (line.once) return takesPart(line, at) ? at : null;
	let month = at;
	while (!takesPart(line, month)) {
		month = nextMonth(month);
		if (hasStopped(line, month) || (end && month >= end)) return null;
	}
	return month;
}

/**
 * The spells of a topic, the earliest first. A line ends when it stops, or
 * before the next complete snapshot that does not have it; an incomplete one
 * ends nothing, and neither does one that only skips it for a few months with
 * nobody in its place. `owner` keeps one person's lines; null keeps everybody's.
 */
export function historyOf(snapshots: Snapshot[], topic: Topic, owner: string | null = null): Spell[] {
	const spells: Open[] = [];
	const sources = linesAbout(snapshots, topic);
	for (const [index, { snapshot, lines }] of sources.entries()) {
		const at = snapshot.at;
		const end = sources.slice(index + 1).find((s) => !s.snapshot.partial)?.snapshot.at ?? null;
		// With more than a year to the next snapshot an amount counts for a year, as everywhere else.
		for (const spell of spells)
			if (spell.to === null && monthsBetween(spell.lastSeen, at) > BUDGET_CARRY) {
				spell.to = shiftMonth(spell.lastSeen, BUDGET_CARRY - 1);
				spell.ended = true;
			}
		const waiting = lines.flatMap((line) => {
			const from = owner === null || same(line.owner, owner) ? startOf(line, at, end) : null;
			return from ? [{ line, from }] : [];
		});
		const taken = new Set<Open>();
		const mine = (s: Open, line: Line) => !taken.has(s) && !s.once && !line.once && same(s.provider, line.provider ?? "") && same(s.owner, line.owner);
		// A stop that is still ahead does not end it yet.
		const going = (s: Open, from: string) => s.to === null || (s.ended && from <= s.to);
		const home = (s: Open, line: Line) => same(s.unit, line.unit ?? "");
		const near = (s: Open, from: string) => s.to !== null && !s.ended && monthsBetween(s.to, from) <= SHORT_GAP + 1 && !spells.some((o) => o !== s && same(o.owner, s.owner) && o.from > (s.to ?? ""));
		// From the surest match to the loosest, each for all lines first, so the order of the rows does not matter.
		const matches: ((s: Open, line: Line, from: string) => boolean)[] = [
			(s, line, from) => going(s, from) && s.key === line.key && home(s, line),
			(s, line, from) => going(s, from) && s.key === line.key && !s.unit,
			(s, line, from) => going(s, from) && Boolean(s.provider) && home(s, line),
			(s, line, from) => going(s, from) && Boolean(s.provider) && !s.unit,
			(s, line, from) => s.key === line.key && (home(s, line) || !s.unit) && near(s, from),
			(s, line, from) => Boolean(s.provider) && (home(s, line) || !s.unit) && near(s, from),
		];
		const pairs = new Map<Line, Open>();
		for (const match of matches)
			for (const { line, from } of waiting) {
				if (pairs.has(line)) continue;
				const spell = [...spells].reverse().find((s) => mine(s, line) && match(s, line, from));
				if (!spell) continue;
				taken.add(spell);
				pairs.set(line, spell);
			}
		if (!snapshot.partial)
			for (const spell of spells)
				if (spell.to === null && !taken.has(spell)) spell.to = shiftMonth(at, -1);
		for (const { line, from } of waiting) {
			let spell = pairs.get(line);
			if (!spell) {
				spell = { id: `${line.key}|${from}`, key: line.key, provider: (line.provider ?? "").trim(), owner: line.owner, unit: line.unit ?? "", from, to: null, skipped: [], steps: [], lastSeen: from, once: Boolean(line.once), ended: false };
				spells.push(spell);
			}
			spell.key = line.key;
			spell.unit = line.unit ?? "";
			spell.lastSeen = from;
			const last = line.once ? from : line.stopped ? shiftMonth(line.stopped, -1) : null;
			spell.to = last && (!end || last < end) ? last : null;
			spell.ended = spell.to !== null;
			spell.skipped.push(...(line.skipped ?? "").split(", ").filter((m) => m > from && (!end || m < end)));
			const step: Step = { at: from, cents: perMonth(line), name: shortName(line), expected: snapshot.status === "projection" };
			const before = spell.steps[spell.steps.length - 1];
			if (!before || before.cents !== step.cents || !same(before.name, step.name)) spell.steps.push(step);
		}
	}
	return spells.sort((a, b) => a.from.localeCompare(b.from)).map(({ id, provider, owner: of, unit, from, to, skipped, steps }) => ({ id, provider, owner: of, unit, from, to, skipped, steps }));
}

export interface MonthRow {
	/** `YYYY-MM`. */
	month: string;
	/** Null for months without an amount; `month` is then the first of them. */
	spell: Spell | null;
	step: Step | null;
	/** The difference with the amount before it in the same spell; 0 when it stayed the same. */
	delta: number;
}

/** The spells month by month, the earliest first, up to and including `until`; months without an amount are one empty row. */
export function monthRows(spells: Spell[], until: string): MonthRow[] {
	const rows: MonthRow[] = [];
	if (!spells.length) return rows;
	for (let month = spells.map((s) => s.from).sort()[0]; month <= until; month = nextMonth(month)) {
		const here = spells.filter((s) => s.from <= month && (s.to ?? until) >= month && !s.skipped.includes(month));
		for (const spell of here) {
			const at = spell.steps.filter((s) => s.at <= month).length - 1;
			const step = spell.steps[at];
			rows.push({ month, spell, step, delta: step.at === month && at > 0 ? step.cents - spell.steps[at - 1].cents : 0 });
		}
		if (!here.length && rows[rows.length - 1]?.spell) rows.push({ month, spell: null, step: null, delta: 0 });
	}
	if (!rows[rows.length - 1]?.spell) rows.pop();
	return rows;
}

/** The months a chart of these spells runs over; one further than the last change, so that one has a length. */
export function spanOf(spells: Spell[], today: string): { from: string; to: string } | null {
	if (!spells.length) return null;
	const from = spells.map((s) => s.from).sort()[0];
	const ends = [...spells.map((s) => s.to ?? ""), ...spells.flatMap((s) => s.steps.map((c) => c.at)), today.slice(0, 7)].sort();
	return { from, to: nextMonth(ends[ends.length - 1]) };
}
