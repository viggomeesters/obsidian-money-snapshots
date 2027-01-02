// Whether a closed month adds up, free of Obsidian: the balances at its start,
// what the bank did to them, and the balances at its end. Whole cents.
import type { BankMonth } from "./bank.ts";
import { lastDay, nextMonth, shiftMonth, type BalanceSeries, type PositionType, type Snapshot } from "./model.ts";

/** A balance noted up to this day of the month still tells how the month before ended. */
export const GRACE_DAYS = 5;
/** What a savings account or a loan may be off, for rounding. */
const TOLERANCE = 5;

/** A balance somebody really saw. */
export interface Reading {
	cents: number;
	date: string;
}

/** `match`: the bank explains it all. `off`: it should, and does not. `value`: what is left is a change in value. `open`: a balance is missing. */
export type Outcome = "match" | "off" | "value" | "open";

export interface CheckRow {
	key: string;
	label: string;
	type: PositionType;
	start: Reading | null;
	/** What the bank did to the balance since `start`; a repayment makes a debt smaller. Null when the bank does not follow this position. */
	moved: number | null;
	/** `start + moved`. */
	expected: number | null;
	end: Reading | null;
	/** `end - expected`. */
	difference: number | null;
	outcome: Outcome;
}

export interface MonthCheck {
	month: string;
	/** The positions the bank follows, and the others that were noted at both ends and changed. */
	rows: CheckRow[];
	/** Over the rows with both balances, debts counted as negative; null when there are none. */
	total: { start: number; moved: number; expected: number; end: number; difference: number } | null;
	/** What the bank accounts that are no position changed by; null when the month does not say. */
	elsewhere: number | null;
	/** Every balance the bank should explain to the cent is right; null when none could be checked. */
	passes: boolean | null;
}

/** What the bank did to each position it follows: its accounts with a key, and the other positions it names. */
function movesOf(bank: BankMonth): Map<string, { cents: number; exact: boolean }> {
	const moves = new Map<string, { cents: number; exact: boolean }>();
	for (const { key, cents, exact } of [...bank.accounts.map((a) => ({ ...a, exact: true })), ...bank.positions]) {
		if (!key) continue;
		const known = moves.get(key);
		moves.set(key, { cents: cents + (known?.cents ?? 0), exact: exact && (known?.exact ?? true) });
	}
	return moves;
}

/** True when the month says which positions the bank followed, so that it can be checked. */
export function canCheck(bank: BankMonth): boolean {
	return !!bank.period && bank.complete && movesOf(bank).size > 0;
}

/**
 * The balances that tell how `month` ended, by key: from the actual snapshots
 * and balance notes of its last day up to the 5th after it. In a snapshot with
 * a column for check dates only a line that was checked in those days counts,
 * so a balance that was carried over or calculated never does. A debt may be
 * checked from the 6th of the month itself: it is paid once, early on.
 */
export function readingsAt(month: string, snapshots: Snapshot[], series: BalanceSeries[] = []): Map<string, Reading> {
	const grace = String(GRACE_DAYS).padStart(2, "0");
	const [from, until] = [lastDay(month), `${nextMonth(month)}-${grace}`];
	const near = (date: string) => date >= from && date <= until;
	const found = new Map<string, Reading>();
	const add = (key: string, cents: number, date: string) => {
		const known = found.get(key);
		if (!known || date >= known.date) found.set(key, { cents, date });
	};
	for (const one of series) for (const point of one.points) if (near(point.date)) add(one.key, point.cents, point.date);
	for (const snapshot of snapshots) {
		if (snapshot.kind !== "balance" || snapshot.status !== "actual" || !near(snapshot.at)) continue;
		for (const line of snapshot.lines) {
			const seen = snapshot.dated ? (line.checked ?? "") : snapshot.at;
			if (line.type === "debt" ? seen > `${month}-${grace}` && seen <= until : near(seen)) add(line.key, line.cents, seen);
		}
	}
	return found;
}

/** The check of a bank month; null when the month does not say which positions it followed. `banks` bridge a start without balances. */
export function checkMonth(bank: BankMonth, banks: BankMonth[], snapshots: Snapshot[], series: BalanceSeries[] = []): MonthCheck | null {
	if (!canCheck(bank)) return null;
	const moves = movesOf(bank);
	const byMonth = new Map(banks.filter(canCheck).map((b) => [b.period, b]));
	const readings = new Map<string, Map<string, Reading>>();
	const at = (month: string) => {
		const known = readings.get(month) ?? readingsAt(month, snapshots, series);
		readings.set(month, known);
		return known;
	};
	const ends = at(bank.period);
	const before = shiftMonth(bank.period, -1);
	// The latest name of a position counts.
	const names = new Map<string, { label: string; type: PositionType }>(series.map((s) => [s.key, s]));
	for (const s of snapshots) if (s.kind === "balance" && s.status === "actual") for (const line of s.lines) names.set(line.key, line);

	const rows: CheckRow[] = [];
	for (const key of new Set([...moves.keys(), ...ends.keys()])) {
		const move = moves.get(key);
		const end = ends.get(key) ?? null;
		const start = { reading: at(before).get(key) ?? null, moved: move?.cents ?? 0 };
		// Nobody noted a balance then: go back to the last one, as long as the bank tells what happened since.
		for (let month = before; move && !start.reading; month = shiftMonth(month, -1)) {
			const earlier = byMonth.get(month);
			const moved = earlier ? movesOf(earlier).get(key) : undefined;
			if (!moved) break;
			start.moved += moved.cents;
			start.reading = at(shiftMonth(month, -1)).get(key) ?? null;
		}
		if (!start.reading) start.moved = move?.cents ?? 0;
		const expected = start.reading ? start.reading.cents + start.moved : null;
		const difference = end && expected !== null ? end.cents - expected : null;
		// A home or a pension the bank does not follow is only worth a row when it changed.
		if (!move && !difference) continue;
		const { label, type } = names.get(key) ?? { label: key, type: "asset" as const };
		const outcome: Outcome = difference === null ? "open" : move?.exact ? (Math.abs(difference) <= TOLERANCE ? "match" : "off") : "value";
		rows.push({ key, label, type, start: start.reading, moved: move ? start.moved : null, expected, end, difference, outcome });
	}
	const order = ["off", "match", "value", "open"];
	rows.sort((a, b) => order.indexOf(a.outcome) - order.indexOf(b.outcome));

	const known = rows.filter((r) => r.difference !== null);
	const sum = (of: (row: CheckRow) => number) => known.reduce((t, r) => t + (r.type === "debt" ? -of(r) : of(r)), 0);
	const keyed = bank.accounts.filter((a) => a.key).reduce((t, a) => t + a.cents, 0);
	return {
		month: bank.period,
		rows,
		total: known.length ? { start: sum((r) => r.start?.cents ?? 0), moved: sum((r) => r.moved ?? 0), expected: sum((r) => r.expected ?? 0), end: sum((r) => r.end?.cents ?? 0), difference: sum((r) => r.difference ?? 0) } : null,
		elsewhere: bank.netChange === null ? null : bank.netChange - keyed,
		passes: rows.some((r) => r.outcome === "off") ? false : rows.some((r) => r.outcome === "match") ? true : null,
	};
}
