// What the savings should hold and what they really hold, month by month, free
// of Obsidian: the forecast says what is left, the balances say what is there.
import type { BankMonth } from "./bank.ts";
import { monthFlow } from "./flows.ts";
import { isMonth, nextMonth, shiftMonth, type BalanceSeries, type CategoryRule, type Snapshot } from "./model.ts";
import { readingsAt } from "./reconcile.ts";

export interface SavingsRow {
	month: string;
	/** What the month starts with; null when nothing is known yet. */
	start: number | null;
	/** `start` is a balance that was noted, and not the expected end of the month before. */
	noted: boolean;
	/** What the forecast leaves in the month; null when no snapshot counts in it. */
	left: number | null;
	/** `start + left`. */
	expected: number | null;
	/** The balance noted at the end of the month. */
	actual: number | null;
	/** `actual - expected`. */
	difference: number | null;
}

/** The savings accounts: every account a bank month names as a position. */
export function savingsKeys(banks: BankMonth[]): string[] {
	return [...new Set(banks.flatMap((b) => b.accounts.map((a) => a.key).filter(Boolean)))];
}

/**
 * The twelve months of `year`. A month starts from the balance noted at the
 * end of the one before; without one from what was expected then, so the rows
 * also look ahead. What is left goes to the savings; a line that puts money
 * in (or takes it from) one of these accounts stays in them. With more than
 * one account a balance only counts when all of them are noted.
 */
export function savingsYear(year: string, keys: string[], budgets: Snapshot[], balances: Snapshot[], series: BalanceSeries[], rules: CategoryRule[]): SavingsRow[] {
	if (!keys.length) return [];
	const own = new Set(keys);
	const first = [...budgets.map((s) => s.at.slice(0, 7)), `${year}-01`].filter(isMonth).sort()[0];
	const rows: SavingsRow[] = [];
	const at = (month: string): number | null => {
		const found = readingsAt(month, balances, series);
		return keys.every((k) => found.has(k)) ? keys.reduce((t, k) => t + (found.get(k)?.cents ?? 0), 0) : null;
	};
	let start = at(shiftMonth(first, -1));
	let noted = start !== null;
	for (let month = first; month <= `${year}-12`; month = nextMonth(month)) {
		const flow = monthFlow(budgets, month, rules);
		const kept = flow ? flow.effects.reduce((t, e) => (e.step === "saving" && own.has(e.line.key) ? t + e.cash : t), 0) : 0;
		const left = flow ? flow.free + kept : null;
		const expected: number | null = start !== null && left !== null ? start + left : null;
		const actual = at(month);
		if (month.startsWith(year)) rows.push({ month, start, noted, left, expected, actual, difference: actual !== null && expected !== null ? actual - expected : null });
		start = actual ?? expected;
		noted = actual !== null;
	}
	return rows.some((r) => r.expected !== null) ? rows : [];
}
