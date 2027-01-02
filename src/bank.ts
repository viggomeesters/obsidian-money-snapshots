// Bank months, free of Obsidian: one note per closed month of bank exports,
// written by another tool, and the comparison of a month with the budget that
// counts in it. Read only; amounts are whole cents.
import { homesOf, inOrder } from "./order.ts";
import {
	budgetFor,
	categoryOrder,
	exactTable,
	isMonth,
	isDate,
	lineTitle,
	linesIn,
	linesOf,
	parseAmount,
	roleOf,
	slug,
	stepOf,
	text,
	titleOf,
	type CategoryRule,
	type Frontmatter,
	type Line,
	type Role,
	type Snapshot,
	type Step,
	timeline,
} from "./model.ts";

/** The header of the one table a bank month is read from; other tables in the note are passed by. */
export const BANK_HEADERS = ["Line", "Category", "Amount", "Note", "Key"];

export interface BankLine {
	label: string;
	category: string;
	/** Positive in the direction of the category's role, as in a budget snapshot. */
	cents: number;
	note: string;
	/** The budget key it belongs to; empty for a line without one. */
	key: string;
}

export interface BankAccount {
	account: string;
	cents: number;
	/** The key of the position in your assets and debts that this account is; empty when it is none. */
	key: string;
}

/** What the bank did to the balance of a position that is not one of its own accounts, such as a mortgage or a fund. */
export interface BankPosition {
	key: string;
	/** The change of the balance; a repayment makes a debt smaller, so it is negative. */
	cents: number;
	/** False when its value also changes by itself, as that of an investment. */
	exact: boolean;
}

export interface BankChecks {
	/** Every line has a category. */
	classified: boolean | null;
	/** The lines add up to the net change of the accounts. */
	balanced: boolean | null;
	/** The change in net worth agrees with the balance snapshots. */
	netWorth: boolean | null;
}

export interface BankMonth {
	path: string;
	name: string;
	/** `YYYY-MM`; empty when the note has none. */
	period: string;
	/** The whole month is covered by the exports. */
	complete: boolean;
	inflow: number | null;
	spent: number | null;
	netChange: number | null;
	netWorthChange: number | null;
	paidIntoPositions: number | null;
	interest: number | null;
	checks: BankChecks;
	accounts: BankAccount[];
	positions: BankPosition[];
	lines: BankLine[];
	/** False when the note has no table with the bank header. */
	found: boolean;
	problems: string[];
}

export function isBank(value: unknown): boolean {
	return text(value).toLowerCase() === "bank";
}

/** `ja`, `yes`, `true` and `nee`, `no`, `false`; null for anything else. */
export function parseCheck(value: unknown): boolean | null {
	if (value === true || value === false) return value;
	const word = text(value).toLowerCase();
	if (["ja", "yes", "true", "y", "j"].includes(word)) return true;
	if (["nee", "no", "false", "n"].includes(word)) return false;
	return null;
}

function cents(value: unknown): number | null {
	if (typeof value === "number") return Number.isFinite(value) ? Math.round(value * 100) : null;
	const raw = text(value);
	return raw ? parseAmount(raw) : null;
}

/** The bank month in a note, or null when the note is none: it needs `finance: bank`. */
export function toBankMonth(path: string, fm: Frontmatter, content: string): BankMonth | null {
	if (!isBank(fm.finance)) return null;
	const problems: string[] = [];
	const base = path.split("/").pop()?.replace(/\.md$/i, "") ?? path;
	const raw = text(fm.period);
	let period = isDate(raw) ? raw.slice(0, 7) : raw;
	if (!isMonth(period)) {
		problems.push(`The property "period" should be a month such as 2026-12.`);
		period = "";
	}
	const amount = (key: string): number | null => {
		if (fm[key] === undefined || fm[key] === null || fm[key] === "") return null;
		const value = cents(fm[key]);
		if (value === null) problems.push(`The property "${key}" is no amount.`);
		return value;
	};
	const accounts: BankAccount[] = [];
	if (Array.isArray(fm.accounts))
		for (const item of fm.accounts) {
			if (typeof item !== "object" || item === null) continue;
			const entry = item as Record<string, unknown>;
			const account = text(entry.account);
			const net = cents(entry.net);
			if (!account || net === null) {
				problems.push(`An account in "accounts" has no name or no readable net amount.`);
				continue;
			}
			accounts.push({ account, cents: net, key: slug(text(entry.key)) });
		}
	const positions: BankPosition[] = [];
	if (Array.isArray(fm.positions))
		for (const item of fm.positions) {
			if (typeof item !== "object" || item === null) continue;
			const entry = item as Record<string, unknown>;
			const key = slug(text(entry.key));
			const change = cents(entry.change);
			if (!key || change === null) {
				problems.push(`A position in "positions" has no key or no readable change.`);
				continue;
			}
			positions.push({ key, cents: change, exact: parseCheck(entry.exact) !== false });
		}
	const rows = exactTable(content, BANK_HEADERS);
	const lines: BankLine[] = [];
	for (const row of rows ?? []) {
		const [label = "", category = "", amountText = "", note = "", key = ""] = row;
		if (!label && !amountText) continue;
		const value = parseAmount(amountText);
		if (value === null) problems.push(`"${label || "A line"}" has no readable amount and counts as 0.`);
		lines.push({ label: label || "No description", category, cents: value ?? 0, note, key: slug(key) });
	}
	if (!rows) problems.push(`This note has no table with the header | ${BANK_HEADERS.join(" | ")} |.`);
	return {
		path,
		name: titleOf(content) || base,
		period,
		complete: parseCheck(fm.complete) === true,
		inflow: amount("inflow"),
		spent: amount("spent"),
		netChange: amount("net_change"),
		netWorthChange: amount("net_worth_change"),
		paidIntoPositions: amount("paid_into_positions"),
		interest: amount("interest"),
		checks: { classified: parseCheck(fm.check_classified), balanced: parseCheck(fm.check_balanced), netWorth: parseCheck(fm.check_net_worth) },
		accounts,
		positions,
		lines,
		found: rows !== null,
		problems,
	};
}

/** In time order; the same month by path. A month without a period comes first. */
export function sortBankMonths(months: BankMonth[]): BankMonth[] {
	return [...months].sort((a, b) => a.period.localeCompare(b.period) || a.path.localeCompare(b.path));
}

/** True when every check that is filled in passed and at least one is. */
export function checksPass(checks: BankChecks): boolean {
	const values = [checks.classified, checks.balanced, checks.netWorth];
	return values.every((v) => v !== false) && values.some((v) => v === true);
}

// --- Budget and actual ---

export interface KeyRow {
	/** The budget key; empty for actual lines without a key. */
	key: string;
	label: string;
	budget: number;
	actual: number;
	/** `actual - budget`. */
	delta: number;
	/** The bank lines behind `actual`. */
	lines: BankLine[];
}

export interface CategoryRow {
	category: string;
	role: Role;
	budget: number;
	actual: number;
	delta: number;
	keys: KeyRow[];
}

export interface BudgetActual {
	month: string;
	/** The budget snapshot that counts in the month; null when none does. */
	budget: Snapshot | null;
	rows: CategoryRow[];
}

/**
 * The month's actual lines next to the budget that counts in it, per
 * category in the order of the settings, and per key within a category. An
 * actual line with a key the budget has is booked on that budget line, in the
 * budget's category, so a key always lands in one place. A budget line that
 * saw no money has an actual of 0. Lines without a key count toward the one
 * budget line of a living category (variable spending has no key); elsewhere
 * they, and keys the budget does not have, are a row of their own.
 */
export function budgetActual(month: BankMonth, snapshots: Snapshot[], rules: CategoryRule[]): BudgetActual {
	const budget = month.period ? budgetFor(snapshots, month.period) : null;
	// Upkeep and depreciation that were not paid never reach the bank.
	const planned = budget ? linesIn(budget, month.period).filter((l) => stepOf(l, rules) !== "reserve") : [];
	const byKey = new Map(planned.map((l) => [l.key, l]));
	// Where each actual line is booked: its budget line's category when its key is known, else its own.
	const booked = month.lines.map((line) => ({ line, category: (line.key ? byKey.get(line.key)?.category : undefined) ?? line.category }));
	const names = categoryOrder([...planned.map((l) => l.category), ...booked.map((b) => b.category)], rules);
	if (planned.some((l) => !l.category) || booked.some((b) => !b.category)) names.push("");
	const homes = homesOf(timeline(snapshots).flatMap((s) => s.lines));
	const rows: CategoryRow[] = [];
	for (const category of names) {
		const id = category.toLowerCase();
		const role = roleOf(category, rules);
		const mine = inOrder(planned.filter((l) => l.category.toLowerCase() === id), homes);
		const keys = new Map<string, KeyRow>();
		for (const line of mine) keys.set(line.key, { key: line.key, label: lineTitle(line), budget: line.cents, actual: 0, delta: 0, lines: [] });
		const loose: KeyRow = { key: "", label: "Without a budget key", budget: 0, actual: 0, delta: 0, lines: [] };
		const single = role === "living" && mine.length === 1 ? keys.get(mine[0].key) : undefined;
		for (const { line } of booked.filter((b) => b.category.toLowerCase() === id)) {
			let row = line.key ? keys.get(line.key) : single;
			if (!row && line.key) {
				// A key the budget does not know: its own row, named after its first line.
				row = { key: line.key, label: line.label, budget: 0, actual: 0, delta: 0, lines: [] };
				keys.set(line.key, row);
			}
			row ??= loose;
			row.actual += line.cents;
			row.lines.push(line);
		}
		const list = [...keys.values()];
		if (loose.lines.length) list.push(loose);
		for (const row of list) row.delta = row.actual - row.budget;
		const sumBudget = list.reduce((sum, r) => sum + r.budget, 0);
		const sumActual = list.reduce((sum, r) => sum + r.actual, 0);
		rows.push({ category, role, budget: sumBudget, actual: sumActual, delta: sumActual - sumBudget, keys: list });
	}
	return { month: month.period, budget, rows };
}

export interface MonthResult {
	income: number;
	out: number;
	/** The fixed costs, and what is left after them; null when only the totals of the month are known. */
	fixed: number | null;
	afterFixed: number | null;
	/** What is left after everything that was paid. */
	left: number;
}

/**
 * The sums of one side of the comparison. A line counts where its forecast puts
 * it, such as a target with living, also when that line skips the month; upkeep
 * that reached the bank was paid. Any other goes with the month's lines in its
 * category when those all count in one place, else by the category's role.
 */
export function resultFrom(compared: BudgetActual, side: "budget" | "actual", rules: CategoryRule[]): MonthResult {
	const { budget, month } = compared;
	const steps = new Map((budget?.lines ?? []).map((l) => [l.key, stepOf({ ...l, paid: true }, rules)]));
	/** The one place where the lines of a category count; null when there are none or several. */
	const placeOf = (category: string): Step | null => {
		const mine = (lines: Line[]) => lines.filter((l) => l.category.toLowerCase() === category.toLowerCase());
		const counting = mine(budget ? linesIn(budget, month) : []);
		// A category that only has lines without this month still says what it is for.
		const places = new Set((counting.length ? counting : mine(budget ? linesOf(budget, month) : [])).map((l) => stepOf(l, rules)).filter((s) => s !== "reserve"));
		return places.size === 1 ? [...places][0] : null;
	};
	let [income, out, fixed] = [0, 0, 0];
	for (const row of compared.rows) {
		const usual = row.role === "expense" ? (placeOf(row.category) ?? "fixed") : null;
		for (const key of row.keys) {
			if (row.role === "income") income += key[side];
			else out += key[side];
			if ((steps.get(key.key) ?? usual) === "fixed") fixed += key[side];
		}
	}
	return { income, out, fixed, afterFixed: income - fixed, left: income - out };
}

/** The category that went over its forecast most, and what did it: one budget line, or the largest of several payments. */
export interface Overrun {
	category: string;
	delta: number;
	line: string;
	payments: BankLine[];
}

/** What went out against the forecast; null without a forecast or without lines to compare. `costs` leaves savings out: putting more aside is no overrun. */
export function overForecast(compared: BudgetActual): { delta: number; costs: number; most: Overrun | null } | null {
	if (!compared.budget || !compared.rows.some((r) => r.keys.some((k) => k.lines.length))) return null;
	const out = compared.rows.filter((r) => r.role !== "income");
	const delta = out.reduce((t, r) => t + r.delta, 0);
	const spent = out.filter((r) => r.role !== "savings");
	const costs = spent.reduce((t, r) => t + r.delta, 0);
	const [row] = spent.filter((r) => r.delta > 0).sort((a, b) => b.delta - a.delta);
	if (!row) return { delta, costs, most: null };
	const [key] = [...row.keys].sort((a, b) => b.delta - a.delta);
	const paid = key.lines.filter((l) => l.cents > 0).sort((a, b) => b.cents - a.cents);
	// One payment without a key of its own, such as on a budget for living, says more than the name of that budget.
	const line = paid.length === 1 && !paid[0].key ? paid[0].label : key.key ? key.label : "";
	return { delta, costs, most: { category: row.category, delta: row.delta, line, payments: paid.length > 1 ? paid.slice(0, 2) : [] } };
}

/** What a bank month left: what came in minus what went out, or the change on the accounts when one of them is missing. */
export function leftIn(month: BankMonth): number | null {
	return month.inflow === null || month.spent === null ? month.netChange : month.inflow - month.spent;
}

/** What really came in and went out, from the lines, or from the totals in the properties when the note has no lines; null when it has neither. */
export function resultOf(month: BankMonth, compared: BudgetActual, rules: CategoryRule[]): MonthResult | null {
	if (month.lines.length) return resultFrom(compared, "actual", rules);
	return month.inflow === null || month.spent === null ? null : { income: month.inflow, out: month.spent, fixed: null, afterFixed: null, left: month.inflow - month.spent };
}
