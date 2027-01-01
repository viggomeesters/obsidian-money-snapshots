// Which months a payment is for, free of Obsidian. The bank pays a line in one
// month (`linesIn`); what it is for may be the month before, a quarter, a year.
import { budgetFor, dueMonths, hasStopped, isDate, isMonth, linesFor, linesIn, linesOf, nextMonth, overMonths, paidIn, paymentOf, repaymentOf, shiftMonth, type Line, type Snapshot } from "./model.ts";

/** How the month screen looks at the same lines: when the bank pays them, the month they are for, or that without one-offs. */
export type Perspective = "liquidity" | "costs" | "basic";

/** Rhythms that go along with the month of payment, as months before or after it. */
const MOVES: Record<string, [number, number]> = { "previous month": [-1, -1], "next month": [1, 1], "previous quarter": [-3, -1] };

const relative = (line: Line) => MOVES[line.covers ?? ""];

/** The months one payment is for with the part of it each gets, in cents that are not rounded yet: equal parts stay equal. */
export function partsOf(covers: string, paid: string, cents: number): Map<string, number> {
	const weights: [string, number][] = [];
	const move = MOVES[covers];
	if (move) for (let by = move[0]; by <= move[1]; by++) weights.push([shiftMonth(paid, by), 1]);
	else if (covers === "year") for (let m = 1; m <= 12; m++) weights.push([`${paid.slice(0, 4)}-${String(m).padStart(2, "0")}`, 1]);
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
	return new Map(weights.map(([month, weight]) => [month, (cents * weight) / total]));
}

/** Whether a line says its payment is for other months. While nobody knows when it is paid, it is spread as always. */
export function isMoved(line: Line): boolean {
	return !!line.covers && !(line.every && !line.once && !dueMonths(line).length);
}

/** Whether one payment is for several months. */
export function isSpread(line: Line, paid: string): boolean {
	return isMoved(line) && partsOf(line.covers ?? "", paid, 1).size > 1;
}

/** What one line comes to in a month by what it is for. */
export interface Share {
	/** The line as it is paid, with `cents` what the month carries of it. */
	line: Line;
	/** The part of `cents` that is a cost: without what a split payment repays. */
	cost: number;
	/** The snapshot that holds `line`: where it is changed. */
	snapshot: Snapshot;
	/** The month of the payment behind it when the line names other months, else null. */
	paidIn: string | null;
	/** True when the line names other months. */
	moved: boolean;
	/** True when only one-offs make it up, also when `line` reads as an ordinary one because it is spread over months. */
	once: boolean;
}

/** The notes that count, per month; asking again for the same list is free. */
const known = new WeakMap<Snapshot[], { counts: Map<string, Snapshot | null>; first: string }>();

/** How many months ahead a payment for this month is looked for. */
const AHEAD = 24;

const costIn = (cents: number, line: Line): number => {
	const payment = paymentOf(line);
	return payment ? (cents * (payment - repaymentOf(line))) / payment : 0;
};

const WHAT = ["cents", "every", "due", "covers", "interest", "repayment", "stopped", "skipped", "category", "leeway", "sort", "paid"] as const;

/**
 * The payments of other months as they would be with a scenario: what it
 * changes, adds or leaves out holds there too, and the rest stays as planned.
 */
function asIf(shown: Snapshot, base: Snapshot | null, month: string): (note: Snapshot, paid: string) => { line: Line; note: Snapshot }[] {
	const plan = (note: Snapshot, paid: string) => linesIn(note, paid).map((line) => ({ line, note }));
	if (!base || base.path === shown.path) return plan;
	const was = new Map(base.lines.map((l) => [l.key, l]));
	const is = new Map(shown.lines.map((l) => [l.key, l]));
	const same = (a: Line, b: Line) => WHAT.every((f) => String(a[f] ?? "") === String(b[f] ?? ""));
	// A one-off or a line that has stopped is never in a copy, so without it nothing was left out.
	const copied = new Set(linesFor(base, shown.at).map((l) => l.key));
	const differs = (key: string) => {
		const [a, b] = [was.get(key), is.get(key)];
		return a && b ? !same(a, b) : a ? copied.has(key) : b !== undefined;
	};
	const changed = linesOf(shown, "").filter((l) => differs(l.key));
	return (note, paid) => [
		// What was paid before the scenario starts stays paid.
		...plan(note, paid).filter(({ line }) => !differs(line.key) || (paid < month && !relative(line))),
		...linesIn({ ...shown, lines: changed }, paid)
			.filter((l) => paid > month || (relative(l) && note.lines.some((x) => x.key === l.key)))
			.map((line) => ({ line, note: shown })),
	];
}

/**
 * The lines of `month` by what they are for. A line without `covers` is for the
 * month it is paid in, or spread evenly when it is paid per quarter or year. One
 * with it gives its payment to the months it names, and a month also gets what
 * is paid for it in others. `shown` stands in for the forecast that counts in
 * the month, such as a scenario. `basic` leaves out one-offs.
 */
export function sharesIn(snapshots: Snapshot[], month: string, shown: Snapshot | null = null, basic = false): Share[] {
	const base = month ? budgetFor(snapshots, month) : null;
	const own = shown ?? base;
	if (!own) return [];
	// A one-off may share its key with an ordinary line, so it is left out per payment.
	const fits = (line: Line) => !basic || !line.once;
	const lines = linesIn(own, month).filter(fits);
	const shares = new Map<string, Share>();
	for (const line of lines) {
		const moved = month !== "" && isMoved(line);
		const one = moved ? { ...line, cents: 0, payment: paymentOf(line) } : overMonths([line], 1)[0];
		shares.set(line.key, { line: one, cost: costIn(one.cents, one), snapshot: own, paidIn: null, moved, once: line.once === true });
	}
	if (!month) return [...shares.values()];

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
	// A month without its own payment still has the line: that payment may be for another month.
	const still = linesOf(own, month).filter((l) => !hasStopped(l, month));
	const mine = new Map(still.filter((l) => !l.once).map((l) => [l.key, l]));
	const add = (share: Share, cents: number, line: Line) => {
		share.line = { ...share.line, cents: share.line.cents + cents };
		share.cost += costIn(cents, line);
		share.moved = true;
	};
	const paymentsIn = asIf(own, base, month);
	if (first || lines.some(isMoved))
		for (let paid = first && first < month ? first : month, last = shiftMonth(month, AHEAD); paid <= last; paid = nextMonth(paid)) {
			const counting = noteIn(paid);
			if (!counting) continue;
			for (const { line, note } of paid === month ? lines.map((l) => ({ line: l, note: own })) : paymentsIn(counting, paid)) {
				if (!isMoved(line) || !line.cents || !fits(line)) continue;
				const cents = partsOf(line.covers ?? "", paid, line.cents).get(month);
				if (!cents) continue;
				const here = mine.get(line.key);
				// Where a note starts to say so, the month before it already has its own payment.
				if (here && !isMoved(here) && relative(line)) continue;
				const share = shares.get(line.key) ?? { line: { ...line, cents: 0 }, cost: 0, snapshot: note, paidIn: null, moved: true, once: line.once === true };
				shares.set(line.key, share);
				share.once = line.once === true && (share.once || !share.line.cents);
				// The line as it is paid, and that of the month itself when it is paid there too.
				if (share.paidIn === null || paid === month) Object.assign(share, { line: { ...line, cents: share.line.cents, payment: paymentOf(line) }, snapshot: note, paidIn: paid });
				add(share, cents, line);
			}
		}
	// The other side of that start: the payment for this month is in a note that does not say so yet, or before the first note of all.
	for (const line of still) {
		const move = isMoved(line) && !line.once ? relative(line) : undefined;
		if (!move) continue;
		for (let by = move[0]; by <= move[1]; by++) {
			const paid = shiftMonth(month, -by);
			const note = noteIn(paid);
			const source = note && paymentsIn(note, paid).find((p) => p.line.key === line.key)?.line;
			if (note && (!source || isMoved(source))) continue;
			const payment = { ...line, cents: paymentOf(line) };
			const cents = partsOf(line.covers ?? "", paid, paidIn(payment, paid)).get(month);
			if (!cents) continue;
			const share = shares.get(line.key) ?? { line: { ...payment, cents: 0, payment: payment.cents }, cost: 0, snapshot: own, paidIn: null, moved: true, once: false };
			shares.set(line.key, share);
			share.paidIn ??= month;
			add(share, cents, payment);
		}
	}
	for (const share of shares.values()) {
		// A scenario is changed in the scenario, never in the forecast it was copied from.
		if (own.path !== base?.path && share.paidIn && own.lines.some((l) => l.key === share.line.key)) Object.assign(share, { snapshot: own, paidIn: month });
		// A yearly bonus is a share of every month then, no longer something of one.
		if (share.line.once && share.moved && (!share.once || isSpread(share.line, month))) share.line = { ...share.line, once: false };
		share.line.cents = Math.round(share.line.cents);
		share.cost = Math.round(share.cost);
	}
	return [...shares.values()];
}

/**
 * The one payment that carries a line in `month`, switched off or not, so it can
 * be switched there: for a monthly line that is paid a month earlier or later.
 * Null when a payment is for several months, or the other month has no such line.
 */
export function paymentFor(snapshots: Snapshot[], month: string, line: Line, shown: Snapshot): { snapshot: Snapshot; line: Line; month: string } | null {
	const move = relative(line);
	if (!move || move[0] !== move[1] || line.every || line.once) return null;
	const paid = shiftMonth(month, -move[0]);
	// A scenario only changes itself.
	const snapshot = budgetFor(snapshots, month)?.path === shown.path ? budgetFor(snapshots, paid) : shown;
	const found = snapshot?.lines.find((l) => l.key === line.key);
	return snapshot && found && found.covers === line.covers && !found.every && !found.once && !hasStopped(found, paid) ? { snapshot, line: found, month: paid } : null;
}

/** `sharesIn` for costs or basic; basic is the usual month, without one-offs. */
export function sharesBy(perspective: Perspective, snapshots: Snapshot[], month: string, shown: Snapshot | null = null): Share[] {
	return sharesIn(snapshots, month, shown, perspective === "basic");
}

/** The lines of `shown` in `month` in one perspective, each with its amount there. */
export function linesBy(perspective: Perspective, snapshots: Snapshot[], month: string, shown: Snapshot): Line[] {
	return perspective === "liquidity" && month ? linesIn(shown, month) : sharesBy(perspective, snapshots, month, shown).map((s) => s.line);
}
