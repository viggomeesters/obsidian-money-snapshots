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
	/** What the forecast adds to the savings: what it leaves, and what it puts in them; null when no snapshot counts in the month. */
	added: number | null;
	/** `start + added`. */
	expected: number | null;
	/** The balance noted at the end of the month. */
	actual: number | null;
	/** `actual - expected`. */
	difference: number | null;
}

/** The accounts a bank month names as a position, without those that are a debt, such as a credit card. */
function keysOf(bank: BankMonth, debts: Set<string>): string[] {
	return [...new Set(bank.accounts.map((a) => a.key).filter((k) => k && !debts.has(k)))].sort();
}

/**
 * The twelve months of `year`. A month starts from the balance noted at the
 * end of the one before; without one from what was expected then, so the rows
 * also look ahead. What is left goes to the savings. The savings accounts of a
 * month are those of the last bank month up to it, or of the first one for the
 * time before; a balance only counts when all of them are noted.
 */
export function savingsYear(year: string, banks: BankMonth[], budgets: Snapshot[], balances: Snapshot[], series: BalanceSeries[], rules: CategoryRule[]): SavingsRow[] {
	const positions = [...series, ...balances.flatMap((s) => s.lines)];
	const known = new Set(positions.map((p) => p.key));
	const debts = new Set(positions.filter((p) => p.type === "debt").map((p) => p.key));
	const named = banks.filter((b) => b.period).map((b) => ({ period: b.period, keys: keysOf(b, debts) })).filter((b) => b.keys.length).sort((a, b) => a.period.localeCompare(b.period));
	if (!named.length) return [];
	const keysIn = (month: string) => (named.filter((b) => b.period <= month).pop() ?? named[0]).keys;
	const at = (month: string, keys: string[]): number | null => {
		const found = readingsAt(month, balances, series);
		return keys.every((k) => found.has(k)) ? keys.reduce((t, k) => t + (found.get(k)?.cents ?? 0), 0) : null;
	};
	const first = [...budgets.map((s) => s.at.slice(0, 7)), `${year}-01`].filter(isMonth).sort()[0];
	const rows: SavingsRow[] = [];
	let keys = keysIn(first);
	let start = at(shiftMonth(first, -1), keys);
	let noted = start !== null;
	for (let month = first; month <= `${year}-12`; month = nextMonth(month)) {
		const now = keysIn(month);
		if (now.join() !== keys.join()) {
			// Other accounts: the sum of the old ones says nothing about these.
			keys = now;
			start = at(shiftMonth(month, -1), keys);
			noted = start !== null;
		}
		const flow = monthFlow(budgets, month, rules);
		// Money into one of these accounts stays in them. Money taken out paid for something, and a line for that
		// often has a key of its own; only a position that is somewhere else, such as a fund, brings new money in.
		const stays = (key: string, cents: number) => keys.includes(key) || (cents < 0 && !known.has(key));
		const kept = flow ? flow.effects.reduce((t, e) => (e.step === "saving" && stays(e.line.key, e.cash) ? t + e.cash : t), 0) : 0;
		const added = flow ? flow.free + kept : null;
		const expected: number | null = start !== null && added !== null ? start + added : null;
		const actual = at(month, keys);
		if (month.startsWith(year)) rows.push({ month, start, noted, added, expected, actual, difference: actual !== null && expected !== null ? actual - expected : null });
		start = actual ?? expected;
		noted = actual !== null;
	}
	return rows.some((r) => r.expected !== null) ? rows : [];
}
