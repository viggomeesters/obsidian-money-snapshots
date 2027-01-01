// Which months a payment is for, free of Obsidian. The bank pays a line in one
// month (`linesIn`); what it is for may be the month before, a quarter, a year.
import { budgetFor, dueMonths, isDate, isMonth, linesIn, nextMonth, overMonths, paymentOf, shiftMonth, type Line, type Snapshot } from "./model.ts";

/** How the month screen looks at the same lines: when the bank pays them, or the month they are for. */
export type Perspective = "liquidity" | "costs";

/** Rhythms that go along with the month of payment, as months before or after it. */
const MOVES: Record<string, [number, number]> = { "previous month": [-1, -1], "next month": [1, 1], "previous quarter": [-3, -1] };

const relative = (line: Line) => MOVES[line.covers ?? ""];

/** The months one payment is for with the part of it each gets, in whole cents that add up to it. */
export function partsOf(covers: string, paidIn: string, cents: number): Map<string, number> {
	const weights: [string, number][] = [];
	const move = MOVES[covers];
	if (move) for (let by = move[0]; by <= move[1]; by++) weights.push([shiftMonth(paidIn, by), 1]);
	else if (covers === "year") for (let m = 1; m <= 12; m++) weights.push([`${paidIn.slice(0, 4)}-${String(m).padStart(2, "0")}`, 1]);
	else {
		const [from, to = from] = covers.split(" to ");
		// With days a month that is only partly covered gets its part; whole months weigh the same.
		if (isDate(from) && isDate(to)) {
			const last = to.slice(0, 7);
			for (let m = from.slice(0, 7); m <= last; m = nextMonth(m)) {
				const first = m === from.slice(0, 7) ? Number(from.slice(8)) : 1;
				const end = m === last ? Number(to.slice(8)) : new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)).getUTCDate();
				weights.push([m, end - first + 1]);
			}
		} else if (isMonth(from) && isMonth(to)) for (let m = from; m <= to; m = nextMonth(m)) weights.push([m, 1]);
	}
	const total = weights.reduce((t, [, w]) => t + w, 0);
	const parts = new Map<string, number>();
	let seen = 0;
	let given = 0;
	for (const [month, weight] of weights) {
		seen += weight;
		const upTo = Math.round((cents * seen) / total);
		parts.set(month, upTo - given);
		given = upTo;
	}
	return parts;
}

/** Whether a line says its payment is for other months. While nobody knows when it is paid, it is spread as always. */
export function isMoved(line: Line): boolean {
	return !!line.covers && !(line.every && !line.once && !dueMonths(line).length);
}

/** What one line comes to in a month by what it is for. */
export interface Share {
	/** The line with `cents` what the month carries of it. */
	line: Line;
	/** The snapshot that holds it: another one when the month itself has no such line. */
	snapshot: Snapshot;
	/** The month it is paid in when the month itself has no such line, else null. */
	paidIn: string | null;
	/** True when a payment for other months is involved. */
	moved: boolean;
}

/** The notes that count, per month; asking again for the same list is free. */
const known = new WeakMap<Snapshot[], { counts: Map<string, Snapshot | null>; first: string }>();

/** How far ahead a payment for this month is looked for. */
const AHEAD = 24;

/**
 * The lines of `month` by what they are for. A line without `covers` is for the
 * month it is paid in, or spread evenly when it is paid per quarter or year. One
 * with it gives its payment to the months it names, and a month also gets what
 * is paid for it in others. `shown` stands in for the forecast that counts in
 * the month, such as a scenario.
 */
export function sharesIn(snapshots: Snapshot[], month: string, shown: Snapshot | null = null): Share[] {
	const own = shown ?? budgetFor(snapshots, month);
	if (!own) return [];
	const lines = linesIn(own, month);
	const plain = (line: Line) => overMonths([line], 1)[0];
	const shares = new Map<string, Share>();
	for (const line of lines) shares.set(line.key, { line: isMoved(line) ? { ...line, cents: 0, payment: paymentOf(line) } : plain(line), snapshot: own, paidIn: null, moved: isMoved(line) });
	if (!month) return lines.map((line) => ({ line: plain(line), snapshot: own, paidIn: null, moved: false }));

	let cache = known.get(snapshots);
	if (!cache) {
		const withMoves = snapshots.filter((s) => s.kind === "budget" && s.at && s.lines.some(isMoved)).map((s) => s.at).sort();
		cache = { counts: new Map(), first: withMoves[0] ?? "" };
		known.set(snapshots, cache);
	}
	const { counts, first } = cache;
	const noteIn = (m: string): Snapshot | null => {
		if (m === month) return own;
		let note = counts.get(m);
		if (note === undefined) counts.set(m, (note = budgetFor(snapshots, m)));
		return note;
	};
	const mine = new Map(lines.map((l) => [l.key, l]));
	const start = first && first < month ? first : month;
	if (first || lines.some(isMoved))
		for (let paid = start, last = shiftMonth(month, AHEAD); paid <= last; paid = nextMonth(paid)) {
			const note = noteIn(paid);
			if (!note) continue;
			for (const line of linesIn(note, paid)) {
				if (!isMoved(line)) continue;
				const cents = partsOf(line.covers ?? "", paid, line.cents).get(month);
				if (!cents) continue;
				const here = mine.get(line.key);
				// Where a note starts to say so, the month before it already has its own payment.
				if (here && !isMoved(here) && relative(line)) continue;
				const share = shares.get(line.key);
				if (share) shares.set(line.key, { ...share, line: { ...share.line, cents: share.line.cents + cents }, paidIn: share.paidIn, moved: true });
				else shares.set(line.key, { line: { ...line, cents, payment: paymentOf(line) }, snapshot: note, paidIn: paid, moved: true });
			}
		}
	// The other side of that start: the payment for this month is in a note that does not say so yet.
	for (const line of lines) {
		const move = isMoved(line) ? relative(line) : undefined;
		if (!move) continue;
		const sources: Line[] = [];
		let notes = 0;
		for (let by = move[0]; by <= move[1]; by++) {
			const note = noteIn(shiftMonth(month, -by));
			if (note) notes++;
			const source = note?.lines.find((l) => l.key === line.key);
			if (source) sources.push(source);
		}
		const share = shares.get(line.key);
		// Before the first note of all nobody knows, so the line stands for itself there too.
		if (share && (sources.length || !notes) && !sources.some(isMoved)) shares.set(line.key, { ...share, line: { ...share.line, cents: plain(line).cents } });
	}
	return [...shares.values()];
}

/** The lines of `shown` in `month` in one perspective, each with its amount there. */
export function linesBy(perspective: Perspective, snapshots: Snapshot[], month: string, shown: Snapshot): Line[] {
	return perspective === "liquidity" && month ? linesIn(shown, month) : sharesIn(snapshots, month, shown).map((s) => s.line);
}
