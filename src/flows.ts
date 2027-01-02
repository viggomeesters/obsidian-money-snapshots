// Three ways to look at the same budget lines, free of Obsidian: liquidity
// (what leaves the bank), costs (what the month really costs) and wealth (what
// repayment and deposits add to it), per month and per year. Whole cents.
import { sharesIn } from "./covers.ts";
import { budgetFor, dueMonths, linesIn, isLoan, isSplit, paymentOf, perMonth, repaymentOf, roleOf, shiftMonth, stepOf, timeline, wearOf, type CategoryRule, type Line, type Snapshot, type Step } from "./model.ts";

/** What one line does in a month. For anything but income: `cash = cost + wealth - reserve`. */
export interface Effect {
	line: Line;
	step: Step;
	/** Money that comes in (income) or leaves the bank (everything else). */
	cash: number;
	cost: number;
	/** Moved into something you own or off something you owe: repayment, saving, investing. */
	wealth: number;
	/** Cost without money leaving the bank yet; negative when a payment uses what was set aside before. */
	reserve: number;
	/** Part of `reserve`: what is paid in another month than the one it is for. */
	spread: number;
	/** Set when the month itself has no such line: the snapshot that holds it and the month it is paid in. */
	elsewhere?: { snapshot: Snapshot; paidIn: string };
}

/**
 * The effect of every line. A payment for upkeep (or depreciation) is a cost
 * by itself, unless the same lines also set an amount aside for that: then the
 * reserve is the cost and the payment only moves money, so nothing counts twice.
 */
export function effectsOf(lines: Line[], rules: CategoryRule[]): Effect[] {
	const reserved = new Set(lines.filter((l) => paymentOf(l) > 0 && stepOf(l, rules) === "reserve").map((l) => wearOf(l)));
	return lines.map((line) => {
		const step = stepOf(line, rules);
		const cents = line.cents;
		if (step === "income") return { line, step, cash: cents, cost: 0, wealth: 0, reserve: 0, spread: 0 };
		if (step === "saving") return { line, step, cash: cents, cost: 0, wealth: cents, reserve: 0, spread: 0 };
		if (step === "reserve") return { line, step, cash: 0, cost: perMonth(line), wealth: 0, reserve: perMonth(line), spread: 0 };
		const wear = wearOf(line);
		if (wear && reserved.has(wear)) return { line, step, cash: cents, cost: 0, wealth: 0, reserve: -cents, spread: 0 };
		const repaid = repaymentOf(line);
		if (line.payment === undefined) return { line, step, cash: cents, cost: cents - repaid, wealth: repaid, reserve: 0, spread: 0 };
		// Paid per quarter or year: the bank pays it at once, the cost is an even share of every month.
		const payment = paymentOf(line);
		const wealth = payment ? Math.round((repaid * cents) / payment) : 0;
		const cost = payment ? Math.round((perMonth(line) * (payment - repaid)) / payment) : 0;
		const spread = cost + wealth - cents;
		return { line, step, cash: cents, cost, wealth, reserve: spread, spread };
	});
}

export interface Flow {
	income: number;
	/** The part of `income` from one-off lines. */
	oneOff: number;
	fixed: number;
	living: number;
	later: number;
	saving: number;
	afterFixed: number;
	afterLiving: number;
	/** Everything that leaves the bank. */
	out: number;
	/** What is left after everything that is paid: the change of the bank balance. */
	free: number;
	/** What the month costs, and its parts. */
	costs: number;
	costFixed: number;
	costLiving: number;
	costLater: number;
	/** Upkeep and depreciation that were not paid. */
	costReserve: number;
	repayment: number;
	/** Cost that did not leave the bank, minus payments from what was set aside. */
	reserve: number;
	/** The part of `reserve` from payments in another month than the one they are for. */
	spread: number;
	/** `free` + repayment + savings: what the month adds to what you own minus what you owe, before wear. */
	toWealth: number;
}

export function flowOf(effects: Effect[]): Flow {
	const sum = (step: Step, field: "cash" | "cost") => effects.reduce((t, e) => (e.step === step ? t + e[field] : t), 0);
	const income = sum("income", "cash");
	const [fixed, living, later, saving] = (["fixed", "living", "later", "saving"] as Step[]).map((s) => sum(s, "cash"));
	const afterFixed = income - fixed;
	const afterLiving = afterFixed - living;
	const free = afterLiving - later - saving;
	const repayment = effects.reduce((t, e) => (e.step === "saving" ? t : t + e.wealth), 0);
	return {
		income,
		oneOff: effects.reduce((t, e) => (e.step === "income" && e.line.once ? t + e.cash : t), 0),
		fixed,
		living,
		later,
		saving,
		afterFixed,
		afterLiving,
		out: fixed + living + later + saving,
		free,
		costs: effects.reduce((t, e) => t + e.cost, 0),
		costFixed: sum("fixed", "cost"),
		costLiving: sum("living", "cost"),
		costLater: sum("later", "cost"),
		costReserve: sum("reserve", "cost"),
		repayment,
		reserve: effects.reduce((t, e) => t + e.reserve, 0),
		spread: effects.reduce((t, e) => t + e.spread, 0),
		toWealth: free + repayment + saving,
	};
}

/** The one-off lines of a month: what they bring in, what they cost the bank, and the month without them. */
export function oneOffsOf(effects: Effect[]): { income: number; spent: number; net: number; without: Flow } {
	const once = effects.filter((e) => e.line.once);
	const income = once.reduce((t, e) => (e.step === "income" ? t + e.cash : t), 0);
	const spent = once.reduce((t, e) => (e.step === "income" ? t : t + e.cash), 0);
	return { income, spent, net: income - spent, without: flowOf(effects.filter((e) => !e.line.once)) };
}

/** Whether anything comes after the fixed costs; without it every later amount repeats `afterFixed`. */
export function hasMore(flow: Flow): boolean {
	return Boolean(flow.living || flow.later || flow.saving);
}

export interface MonthFlow extends Flow {
	month: string;
	/** The snapshot that counts in the month. */
	snapshot: Snapshot;
	effects: Effect[];
}

/** The effects of a month with the cost of every payment in the months it is for; the bank pays it when it does. */
function moved(effects: Effect[], snapshots: Snapshot[], month: string, rules: CategoryRule[]): Effect[] {
	const shares = sharesIn(snapshots, month).filter((s) => s.moved);
	if (!shares.length) return effects;
	// A payment from what was set aside is no cost in any month.
	const reserved = new Set(effects.filter((e) => e.step === "reserve" && e.cost > 0).map((e) => wearOf(e.line)));
	const setAside = (line: Line) => wearOf(line) !== null && reserved.has(wearOf(line));
	const byKey = new Map(shares.map((s) => [s.line.key, s]));
	const fits = (step: Step) => step === "fixed" || step === "living" || step === "later";
	const here = effects.map((e) => {
		const share = byKey.get(e.line.key);
		byKey.delete(e.line.key);
		if (!share || !fits(e.step) || setAside(e.line)) return e;
		const { cost } = share;
		const spread = cost + e.wealth - e.cash;
		return { ...e, cost, reserve: spread, spread };
	});
	for (const { line, cost, snapshot, paidIn, once } of byKey.values()) {
		const step = stepOf(line, rules);
		if (!paidIn || !fits(step) || setAside(line)) continue;
		here.push({ line: { ...line, cents: 0, once }, step, cash: 0, cost, wealth: 0, reserve: cost, spread: cost, elsewhere: { snapshot, paidIn } });
	}
	return here;
}

/** One month, from the snapshot that counts in it; null when none does. */
export function monthFlow(snapshots: Snapshot[], month: string, rules: CategoryRule[]): MonthFlow | null {
	const snapshot = budgetFor(snapshots, month);
	if (!snapshot) return null;
	const effects = moved(effectsOf(linesIn(snapshot, month), rules), snapshots, month, rules);
	return { month, snapshot, effects, ...flowOf(effects) };
}

export interface YearFlow {
	year: string;
	/** January to December. */
	months: { month: string; flow: MonthFlow | null }[];
	/** The sum of the months that have a snapshot. */
	sum: Flow;
	/** How many months that are. */
	counted: number;
}

export function yearFlow(snapshots: Snapshot[], year: string, rules: CategoryRule[]): YearFlow {
	const months = Array.from({ length: 12 }, (_, i) => {
		const month = `${year}-${String(i + 1).padStart(2, "0")}`;
		return { month, flow: monthFlow(snapshots, month, rules) };
	});
	const known = months.map((m) => m.flow).filter((f): f is MonthFlow => f !== null);
	const sum = flowOf([]);
	for (const flow of known) for (const key of Object.keys(sum) as (keyof Flow)[]) sum[key] += flow[key];
	return { year, months, sum, counted: known.length };
}

/** What leaves the bank in these months per category, the largest first. */
export function spendingOf(flows: MonthFlow[]): { category: string; cents: number }[] {
	const sums = new Map<string, { category: string; cents: number }>();
	for (const e of flows.flatMap((f) => f.effects)) {
		if (e.step === "income" || !e.cash) continue;
		const id = e.line.category.trim().toLowerCase();
		const sum = sums.get(id) ?? { category: e.line.category.trim(), cents: 0 };
		sum.cents += e.cash;
		sums.set(id, sum);
	}
	return [...sums.values()].filter((s) => s.cents).sort((a, b) => b.cents - a.cents);
}

/** Something that makes a month different from the usual one. */
export interface Ahead {
	month: string;
	/** A month that is short after fixed costs, a one-off, a payment once or twice a year, or a line that stops. */
	what: "short" | "once" | "yearly" | "stops";
	/** The line it is about; null for the month itself. */
	line: Line | null;
	/** What it does to the bank: plus comes in. For a line that stops, what it changes per month. */
	cents: number;
}

/** What stands out in the months from `from` on, by month; a short month first, then the largest amounts. */
export function aheadOf(snapshots: Snapshot[], from: string, months: number, rules: CategoryRule[]): Ahead[] {
	return Array.from({ length: months }, (_, i) => shiftMonth(from, i)).flatMap((month) => {
		const flow = monthFlow(snapshots, month, rules);
		if (!flow) return [];
		const list: Ahead[] = [];
		for (const { line, step, cash } of flow.effects) {
			// Without a known month a share of it stands in every month.
			if (!cash || !(line.once || ((line.every === "year" || line.every === "half-year") && dueMonths(line).length))) continue;
			list.push({ month, what: line.once ? "once" : "yearly", line, cents: step === "income" ? cash : -cash });
		}
		for (const line of flow.snapshot.lines) {
			const cents = perMonth(line);
			if (line.stopped === month && !line.once && cents && stepOf(line, rules) !== "reserve") list.push({ month, what: "stops", line, cents: stepOf(line, rules) === "income" ? -cents : cents });
		}
		list.sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
		return flow.afterFixed < 0 ? [{ month, what: "short", line: null, cents: flow.afterFixed }, ...list] : list;
	});
}

/** The years to choose from: from the first snapshot to the last one or this year, whichever is later. */
export function yearsOf(snapshots: Snapshot[], today: string): string[] {
	return yearSpan(timeline(snapshots.filter((s) => s.kind === "budget")).map((s) => s.at), today);
}

/** Every year from the first of these months to the last one or this year, whichever is later. */
export function yearSpan(months: string[], today: string): string[] {
	const years = months.filter(Boolean).map((m) => Number(m.slice(0, 4)));
	if (!years.length) return [];
	const first = Math.min(...years);
	const last = Math.max(...years, Number(today.slice(0, 4)));
	return Array.from({ length: last - first + 1 }, (_, i) => String(first + i).padStart(4, "0"));
}

// --- Is it still right ---

/** After this many months an amount is due for a new check. */
export const CHECK_MONTHS = 6;

export type CheckState = "current" | "stale" | "unchecked";

/** Whether the amount was checked in the last half year; a date still to come is no check. */
export function checkState(line: Line, today: string): CheckState {
	const checked = line.checked ?? "";
	if (!checked || checked > today) return "unchecked";
	const [y, m, d] = today.split("-").map(Number);
	// The last day of a shorter month stands in for a day it does not have.
	const month = new Date(Date.UTC(y, m - 1 - CHECK_MONTHS, 1));
	const days = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
	month.setUTCDate(Math.min(d, days));
	return checked >= month.toISOString().slice(0, 10) ? "current" : "stale";
}

export interface LabelGaps {
	lines: number;
	/** Costs without a leeway label; income and savings need none. */
	leeway: number;
	source: number;
	unchecked: number;
	stale: number;
	/** Mortgages and loans not split into interest and repayment. */
	split: number;
}

export function needsLeeway(line: Line, rules: CategoryRule[]): boolean {
	const role = roleOf(line.category, rules);
	return !line.leeway && role !== "income" && role !== "savings";
}

export function needsSplit(line: Line, rules: CategoryRule[]): boolean {
	return isLoan(line) && !isSplit(line) && !["income", "saving"].includes(stepOf(line, rules));
}

export function labelGaps(lines: Line[], rules: CategoryRule[], today: string): LabelGaps {
	const count = (test: (line: Line) => boolean) => lines.filter(test).length;
	return {
		lines: lines.length,
		leeway: count((l) => needsLeeway(l, rules)),
		source: count((l) => !l.origin),
		unchecked: count((l) => checkState(l, today) === "unchecked"),
		stale: count((l) => checkState(l, today) === "stale"),
		split: count((l) => needsSplit(l, rules)),
	};
}

// --- Links in a source ---

export interface SourcePart {
	text: string;
	/** A note's link path, or a web address. */
	note?: string;
	url?: string;
}

/** The text of a source with its `[[notes]]` and web addresses apart, so they can be opened. */
export function sourceParts(text: string): SourcePart[] {
	const parts: SourcePart[] = [];
	let at = 0;
	for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|https?:\/\/[^\s)\]]*[^\s)\].,;:]/g)) {
		if (m.index > at) parts.push({ text: text.slice(at, m.index) });
		if (m[1]) parts.push({ text: m[2] ?? m[1].split("/").pop() ?? m[1], note: m[1] });
		else parts.push({ text: m[0].replace(/^https?:\/\//, ""), url: m[0] });
		at = m.index + m[0].length;
	}
	if (at < text.length) parts.push({ text: text.slice(at) });
	return parts;
}
