// The domain rules, free of Obsidian: what a snapshot is, how its table of
// lines is read and written, and the totals, series and differences the
// dashboard shows. Amounts are whole cents everywhere.

export type Kind = "budget" | "balance";
/**
 * `actual`: how it was or is. `projection`: what is expected; it counts in the
 * timeline until an actual snapshot takes its place. `scenario`: a what-if
 * that never counts in the timeline and is only put next to it.
 */
export type Status = "actual" | "projection" | "scenario";
/** What a budget category does in the sums. */
export type Role = "income" | "expense" | "savings" | "living";
export type PositionType = "asset" | "debt";
/** What can be done about a cost: nothing, end it, steer it, put it off, or it is no cost but builds wealth. */
export type Leeway = "fixed" | "cancellable" | "target" | "deferrable" | "wealth";

/** A rhythm other than every month. */
export type Every = "quarter" | "half-year" | "year";

export const KIND_INFO: Record<Kind, { label: string; icon: string; line: string }> = {
	budget: { label: "Months", icon: "calendar-days", line: "Line" },
	balance: { label: "Assets and debts", icon: "landmark", line: "Position" },
};

export interface Line {
	/** Stable across snapshots, so a line keeps its trend when its label changes. */
	key: string;
	label: string;
	/** Budget: the category. Balance: the group. */
	category: string;
	/** Balance only. */
	type: PositionType;
	owner: string;
	cents: number;
	note: string;
	/** Budget: what sort of line it is within its category, such as salary, allowance or upkeep. Free text. */
	sort?: string;
	/** Budget: null or absent when the line has no label yet. */
	leeway?: Leeway | null;
	/** Where the amount comes from; may hold links. */
	origin?: string;
	/** The day the amount was last checked, `YYYY-MM-DD`; empty when never. */
	checked?: string;
	/** Budget: the home, car or person the line belongs to; lines of one category are summed per one. */
	unit?: string;
	/** Budget: the first month it no longer counts, `YYYY-MM`; empty when it goes on. */
	stopped?: string;
	/** Budget: single months it does not count in, `YYYY-MM` with commas between them. */
	skipped?: string;
	/** Budget: counts only in the first month of its snapshot. */
	once?: boolean;
	/** Budget, upkeep and depreciation only: money really left the bank for it. */
	paid?: boolean;
	/** Budget: who is paid or who pays, such as an energy company or an employer. */
	provider?: string;
	/** Budget: the bank account it goes through. */
	account?: string;
	/** Budget: how often it is paid when that is not every month; the amount is then the one of each payment. */
	every?: Every | null;
	/** Budget: the months of the year it is paid in, `1, 4, 7, 10`; empty when nobody knows yet. */
	due?: string;
	/** Budget: the months a payment is for when that is not the month it is paid in, in the form `parseCovers` gives; empty otherwise. */
	covers?: string;
	/** Set by `linesIn` on a line that is not paid every month: the amount of one payment, while `cents` is what the month pays. Never stored. */
	payment?: number;
	/** Budget: the part of a mortgage or loan payment that is interest. */
	interest?: number | null;
	/** Budget: the part that lowers the debt. */
	repayment?: number | null;
	/** The row as it stood in the note; columns the plugin does not know are written back from here. */
	cells: string[];
	/** The row's own text in the note; a line nobody changed is written back as this. */
	source?: string;
}

export interface Snapshot {
	path: string;
	kind: Kind;
	name: string;
	/** Budget: the first month it counts for, `YYYY-MM`. Balance: its date, `YYYY-MM-DD`. */
	at: string;
	status: Status;
	/** Incomplete: it misses lines that belong to the whole picture, so it feeds the trend per line but not the totals over time. */
	partial: boolean;
	lines: Line[];
	/** The table has a column for the day a line was checked, so a line without one was not. */
	dated?: boolean;
	/** What could not be read, in words for the reader. */
	problems: string[];
}

export type Frontmatter = Record<string, unknown>;

// --- Text helpers ---

/** Lowercase kebab-case, for keys and file names. */
export function slug(text: string): string {
	return text
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export function dateKey(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isMonth(text: string): boolean {
	const m = /^(\d{4})-(\d{2})$/.exec(text);
	return !!m && +m[2] >= 1 && +m[2] <= 12;
}

export function isDate(text: string): boolean {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
	if (!m) return false;
	const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
	return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

/** The month after `month`, both `YYYY-MM`. */
export function nextMonth(month: string): string {
	const [y, m] = month.split("-").map(Number);
	return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/** The month `by` months after `month`, or before it when negative. */
export function shiftMonth(month: string, by: number): string {
	const [y, m] = month.split("-").map(Number);
	const d = new Date(Date.UTC(y, m - 1 + by, 1));
	return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// --- Amounts ---

/**
 * Whole cents from what a person types: `1911.97`, `1.911,97`, `€ 1,911.97`,
 * `-20`, `1 250`. Null when it is no amount.
 */
export function parseAmount(raw: string): number | null {
	let text = raw.replace(/[\s'\u2019]/g, "").replace(/\u2212/g, "-");
	let negative = false;
	if (/^\(.*\)$/.test(text)) {
		negative = true;
		text = text.slice(1, -1);
	}
	// A sign, a currency (`€`, `kr.`, `EUR`) before or after, and digits with separators: nothing else is an amount.
	const m = /^([+-]?)(?:[\p{L}\p{Sc}]+\.?)*([+-]?)([\d.,]+?)(-?)(?:[\p{L}\p{Sc}]+\.?)*$/u.exec(text);
	if (!m) return null;
	const signs = [m[1], m[2], m[4]].filter(Boolean);
	if (signs.length > 1) return null;
	if (signs[0] === "-") negative = true;
	text = m[3];
	if (!/\d/.test(text)) return null;
	const lastDot = text.lastIndexOf(".");
	const lastComma = text.lastIndexOf(",");
	let decimal = -1;
	if (lastDot !== -1 && lastComma !== -1) decimal = Math.max(lastDot, lastComma);
	else {
		const at = Math.max(lastDot, lastComma);
		if (at !== -1) {
			const sep = text[at];
			const once = text.indexOf(sep) === at;
			const tail = text.length - at - 1;
			// One separator with exactly three digits behind it groups thousands (1.250), unless it reads 0.125.
			if (once && !(tail === 3 && at > 0 && text.slice(0, at) !== "0")) decimal = at;
		}
	}
	const whole = (decimal === -1 ? text : text.slice(0, decimal)).replace(/[.,]/g, "");
	const fraction = decimal === -1 ? "" : text.slice(decimal + 1).replace(/[.,]/g, "");
	if (!/^\d*$/.test(whole) || !/^\d*$/.test(fraction)) return null;
	const cents = Math.round(Number(`${whole || "0"}.${fraction || "0"}`) * 100);
	if (!Number.isFinite(cents)) return null;
	return negative ? -cents : cents;
}

/** `1911.97`: how an amount is stored in a note, never ambiguous. */
export function storeAmount(cents: number): string {
	const abs = Math.abs(cents);
	return `${cents < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** The amount as a number for a property (`1911.97`). */
export function amountNumber(cents: number): number {
	return cents / 100;
}

// --- Categories ---

export interface CategoryRule {
	name: string;
	role: Role;
}

export const DEFAULT_CATEGORIES: CategoryRule[] = [
	{ name: "Income", role: "income" },
	{ name: "Benefits", role: "income" },
	{ name: "Housing", role: "expense" },
	{ name: "Utilities", role: "expense" },
	{ name: "Transport", role: "expense" },
	{ name: "Health", role: "expense" },
	{ name: "Children", role: "expense" },
	{ name: "Subscriptions", role: "expense" },
	{ name: "Debts", role: "expense" },
	{ name: "Savings", role: "savings" },
	{ name: "Living", role: "living" },
];

const ROLES: Role[] = ["income", "expense", "savings", "living"];

/** `Name = role` per line; a line without a role is an expense. Bad lines are skipped. */
export function parseCategories(text: string): CategoryRule[] {
	const rules: CategoryRule[] = [];
	for (const raw of text.split(/\r?\n/)) {
		const [left, right] = raw.split("=");
		const name = cleanCell(left ?? "");
		const role = (right ?? "expense").trim().toLowerCase() as Role;
		if (!name || !ROLES.includes(role)) continue;
		if (rules.some((r) => r.name.toLowerCase() === name.toLowerCase())) continue;
		rules.push({ name, role });
	}
	return rules;
}

export function categoriesText(rules: CategoryRule[]): string {
	return rules.map((r) => `${r.name} = ${r.role}`).join("\n");
}

/** The role of a category; one the settings do not name is an expense. */
export function roleOf(category: string, rules: CategoryRule[]): Role {
	const wanted = category.trim().toLowerCase();
	return rules.find((r) => r.name.toLowerCase() === wanted)?.role ?? "expense";
}

/**
 * The categories of `lines` in a fixed order: those of the settings first, in
 * their order, then the others by name. The colour of a category follows this
 * place, so it never changes with what a snapshot happens to hold.
 */
export function categoryOrder(names: string[], rules: CategoryRule[]): string[] {
	const seen = new Map<string, string>();
	for (const name of names) if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
	const out: string[] = [];
	for (const rule of rules) {
		const found = seen.get(rule.name.toLowerCase());
		if (found !== undefined) {
			out.push(rule.name);
			seen.delete(rule.name.toLowerCase());
		}
	}
	return [...out, ...[...seen.values()].sort((a, b) => a.localeCompare(b))];
}

/** The place of a category among the settings' categories, or -1 for one they do not name. */
export function categoryIndex(category: string, rules: CategoryRule[]): number {
	const wanted = category.trim().toLowerCase();
	return rules.findIndex((r) => r.name.toLowerCase() === wanted);
}

// --- The table of lines ---

type Field = "label" | "category" | "type" | "owner" | "amount" | "note" | "key" | "leeway" | "source" | "checked" | "unit" | "stopped" | "skipped" | "once" | "paid" | "interest" | "repayment" | "provider" | "account" | "every" | "due" | "covers";

const HEADER_FIELD: Record<string, Field> = {
	line: "label",
	position: "label",
	item: "label",
	name: "label",
	post: "label",
	category: "category",
	group: "category",
	rubriek: "category",
	groep: "category",
	type: "type",
	soort: "type",
	owner: "owner",
	eigenaar: "owner",
	amount: "amount",
	balance: "amount",
	bedrag: "amount",
	saldo: "amount",
	note: "note",
	notes: "note",
	notitie: "note",
	toelichting: "note",
	key: "key",
	leeway: "leeway",
	speelruimte: "leeway",
	source: "source",
	bron: "source",
	herkomst: "source",
	checked: "checked",
	"last checked": "checked",
	gecontroleerd: "checked",
	"laatst gecontroleerd": "checked",
	for: "unit",
	voor: "unit",
	home: "unit",
	house: "unit",
	huis: "unit",
	woning: "unit",
	stopped: "stopped",
	"stopped from": "stopped",
	gestopt: "stopped",
	"gestopt vanaf": "stopped",
	skipped: "skipped",
	overgeslagen: "skipped",
	once: "once",
	"one-off": "once",
	eenmalig: "once",
	paid: "paid",
	betaald: "paid",
	interest: "interest",
	rente: "interest",
	repayment: "repayment",
	aflossing: "repayment",
	provider: "provider",
	aanbieder: "provider",
	leverancier: "provider",
	account: "account",
	rekening: "account",
	every: "every",
	frequency: "every",
	ritme: "every",
	frequentie: "every",
	due: "due",
	"paid in": "due",
	"betaald in": "due",
	covers: "covers",
	"geldt voor": "covers",
};

const COLUMNS: Record<Kind, { field: Field; header: string }[]> = {
	budget: [
		{ field: "label", header: "Line" },
		{ field: "category", header: "Category" },
		{ field: "amount", header: "Amount" },
		{ field: "note", header: "Note" },
		{ field: "key", header: "Key" },
	],
	balance: [
		{ field: "label", header: "Position" },
		{ field: "type", header: "Type" },
		{ field: "category", header: "Group" },
		{ field: "owner", header: "Owner" },
		{ field: "amount", header: "Amount" },
		{ field: "note", header: "Note" },
		{ field: "key", header: "Key" },
	],
};

/** Columns a table gets only when a line has something to put in them. */
const OPTIONAL_COLUMNS: Record<Kind, { field: Field; header: string }[]> = {
	budget: [
		{ field: "unit", header: "For" },
		{ field: "type", header: "Type" },
		{ field: "provider", header: "Provider" },
		{ field: "owner", header: "Owner" },
		{ field: "account", header: "Account" },
		{ field: "every", header: "Every" },
		{ field: "due", header: "Due" },
		{ field: "covers", header: "Covers" },
		{ field: "leeway", header: "Leeway" },
		{ field: "source", header: "Source" },
		{ field: "checked", header: "Checked" },
		{ field: "stopped", header: "Stopped" },
		{ field: "skipped", header: "Skipped" },
		{ field: "once", header: "Once" },
		{ field: "paid", header: "Paid" },
		{ field: "interest", header: "Interest" },
		{ field: "repayment", header: "Repayment" },
	],
	balance: [
		{ field: "source", header: "Source" },
		{ field: "checked", header: "Checked" },
	],
};

/** One line of text without the characters that would break a table cell. */
export function cleanCell(text: string): string {
	return text.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
}

function splitRow(line: string): string[] | null {
	const text = line.trim();
	if (!text.startsWith("|")) return null;
	const cells: string[] = [];
	let current = "";
	for (let i = 1; i < text.length; i++) {
		const ch = text[i];
		if (ch === "\\" && text[i + 1] === "|") {
			current += "|";
			i++;
		} else if (ch === "|") {
			cells.push(current.trim());
			current = "";
		} else current += ch;
	}
	if (current.trim()) cells.push(current.trim());
	return cells;
}

const isDivider = (cells: string[]) => cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c));

function parseType(text: string): PositionType | null {
	const t = text.trim().toLowerCase();
	if (["asset", "assets", "bezit", "bezitting", "bezittingen", "activa"].includes(t)) return "asset";
	if (["debt", "debts", "liability", "liabilities", "loan", "mortgage", "schuld", "schulden", "lening", "hypotheek", "passiva"].includes(t)) return "debt";
	return null;
}

const LEEWAY_WORDS: Record<Leeway, string[]> = {
	fixed: ["fixed", "vast", "ligt vast"],
	cancellable: ["cancellable", "cancelable", "opzegbaar"],
	target: ["target", "target amount", "guideline", "richtbedrag"],
	deferrable: ["deferrable", "can wait", "postponable", "uitstelbaar"],
	wealth: ["wealth", "builds wealth", "vermogen"],
};
export const LEEWAYS = Object.keys(LEEWAY_WORDS) as Leeway[];

export const LEEWAY_LABEL: Record<Leeway, string> = {
	fixed: "Fixed",
	cancellable: "Cancellable",
	target: "Target amount",
	deferrable: "Can wait",
	wealth: "Builds wealth",
};

export function parseLeeway(text: string): Leeway | null {
	const word = text.trim().toLowerCase();
	return LEEWAYS.find((l) => LEEWAY_WORDS[l].includes(word)) ?? null;
}

const EVERY_WORDS: Record<Every | "month", string[]> = {
	month: ["month", "monthly", "maand", "maandelijks"],
	quarter: ["quarter", "quarterly", "kwartaal", "per kwartaal"],
	"half-year": ["half-year", "half year", "half-yearly", "halfjaar", "halfjaarlijks"],
	year: ["year", "yearly", "annual", "annually", "jaar", "jaarlijks"],
};
export const EVERIES: Every[] = ["quarter", "half-year", "year"];
export const EVERY_LABEL: Record<Every | "month", string> = { month: "Monthly", quarter: "Quarterly", "half-year": "Half-yearly", year: "Yearly" };
const EVERY_MONTHS: Record<Every, number> = { quarter: 3, "half-year": 6, year: 12 };

/** How often a line is paid; null for every month and for a word it does not know. */
export function parseEvery(text: string): Every | null {
	const word = text.trim().toLowerCase();
	return EVERIES.find((e) => EVERY_WORDS[e].includes(word)) ?? null;
}

const MONTH_WORDS = "jan january januari|feb february februari|mar mrt march maart|apr april|may mei|jun june juni|jul july juli|aug august augustus|sep sept september|oct okt october oktober|nov november|dec december".split("|").map((words) => words.split(" "));

/** The months of the year in a cell as `1, 4, 7, 10`, also from `2027-04`, `Apr` or `april`; what is no month is left out. */
export function parseDue(text: string): string {
	const months = text
		.split(/[,;\s]+/)
		.map((m) => (/^\d{1,2}$/.test(m) ? Number(m) : Number(parseMonth(m).slice(5)) || MONTH_WORDS.findIndex((words) => words.includes(m.toLowerCase())) + 1))
		.filter((m) => m >= 1 && m <= 12);
	return [...new Set(months)].sort((a, b) => a - b).join(", ");
}

/** The months of the year a line is paid in: one month is enough, the others follow from the rhythm. */
export function dueMonths(line: Line): number[] {
	const named = (line.due ?? "").split(", ").filter(Boolean).map(Number);
	if (!line.every || named.length !== 1) return named;
	const step = EVERY_MONTHS[line.every];
	return Array.from({ length: 12 / step }, (_, i) => ((named[0] - 1 + i * step) % 12) + 1).sort((a, b) => a - b);
}

/** The amount of one payment, also on a line as it counts in one month. */
export function paymentOf(line: Line): number {
	return line.payment ?? line.cents;
}

/** What a line comes down to per month. */
export function perMonth(line: Line): number {
	if (!line.every || line.once) return paymentOf(line);
	return Math.round((paymentOf(line) * timesAYear(line)) / 12);
}

/** How often a line is paid in a year. Months that are named decide: a tax in ten terms is `year` with ten months. */
function timesAYear(line: Line): number {
	return line.every ? dueMonths(line).length || 12 / EVERY_MONTHS[line.every] : 12;
}

/** The lines with what they come to in a number of months, whenever the bank pays them; a one-off is the same in each. `payment` stays, so a split still fits. */
export function overMonths(lines: Line[], months: number): Line[] {
	return lines.map((l) => (l.once ? l : { ...l, cents: Math.round((paymentOf(l) * timesAYear(l) * months) / 12), payment: paymentOf(l) }));
}

/** What a line pays in `month`: the whole payment in its own months, nothing in the others, and an even share while its months are not known. */
export function paidIn(line: Line, month: string): number {
	if (!line.every || line.once) return paymentOf(line);
	const due = dueMonths(line);
	if (!due.length || !isMonth(month)) return perMonth(line);
	return due.includes(Number(month.slice(5))) ? paymentOf(line) : 0;
}

/** A day as `YYYY-MM-DD`, also from `31-12-2026`; empty when it is none. */
export function parseDay(text: string): string {
	const raw = text.trim();
	const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(raw);
	const day = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : raw;
	return isDate(day) ? day : "";
}

/** `2027-02`, also from `02-2027` or a whole date; empty when it is no month. */
export function parseMonth(text: string): string {
	const raw = text.trim();
	const day = parseDay(raw);
	if (day) return day.slice(0, 7);
	const m = /^(\d{1,2})-(\d{4})$/.exec(raw);
	const month = m ? `${m[2]}-${m[1].padStart(2, "0")}` : raw;
	return isMonth(month) ? month : "";
}

/** The months in a cell as `2027-02, 2027-06`, in order and each once; what is no month is left out. */
export function parseMonths(text: string): string {
	return [...new Set(text.split(/[,;\s]+/).map(parseMonth).filter(Boolean))].sort().join(", ");
}

/** The parts of such a cell that are no month. */
const unreadMonths = (text: string) => text.split(/[,;\s]+/).filter((m) => m && !parseMonth(m));

const isYes = (text: string) => ["yes", "y", "true", "x", "ja", "j"].includes(text.trim().toLowerCase());

interface FoundTable {
	/** Line numbers of the header and of the line after the last row. */
	start: number;
	end: number;
	headers: string[];
	divider: string[];
	fields: (Field | null)[];
	rows: string[][];
}

/** The number of lines the properties take at the top of a note. */
function frontmatterLines(lines: string[]): number {
	if (lines[0]?.replace(/^\uFEFF/, "").trimEnd() !== "---") return 0;
	for (let i = 1; i < lines.length; i++) if (lines[i].trimEnd() === "---") return i + 1;
	return 0;
}

/** The first table with an amount column, under the properties and outside code fences. */
function findTable(lines: string[]): FoundTable | null {
	let fence: string | null = null;
	for (let i = frontmatterLines(lines); i < lines.length - 1; i++) {
		const mark = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
		if (mark) {
			if (fence === null) fence = mark[1][0];
			else if (fence === mark[1][0]) fence = null;
			continue;
		}
		if (fence !== null) continue;
		const headers = splitRow(lines[i]);
		const divider = splitRow(lines[i + 1]);
		if (!headers || !divider || !isDivider(divider)) continue;
		const fields: (Field | null)[] = headers.map((h) => (Object.prototype.hasOwnProperty.call(HEADER_FIELD, h.toLowerCase()) ? HEADER_FIELD[h.toLowerCase()] : null));
		// A column name counts once: a second "Note" is an unknown column and is kept as it is.
		for (const [index, field] of fields.entries()) if (field && fields.indexOf(field) !== index) fields[index] = null;
		if (!fields.includes("amount") || !fields.includes("label")) continue;
		const rows: string[][] = [];
		let end = i + 2;
		for (; end < lines.length; end++) {
			const cells = splitRow(lines[end]);
			if (!cells) break;
			rows.push(cells);
		}
		return { start: i, end, headers, divider, fields, rows };
	}
	return null;
}

/**
 * The rows of the first table whose header is exactly `headers` (case and
 * spacing aside), under the properties and outside code fences; null when the
 * note has no such table. Other tables are passed by.
 */
export function exactTable(content: string, headers: string[]): string[][] | null {
	const lines = content.split(/\r?\n/);
	const wanted = headers.map((h) => h.toLowerCase());
	let fence: string | null = null;
	for (let i = frontmatterLines(lines); i < lines.length - 1; i++) {
		const mark = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
		if (mark) {
			if (fence === null) fence = mark[1][0];
			else if (fence === mark[1][0]) fence = null;
			continue;
		}
		if (fence !== null) continue;
		const head = splitRow(lines[i]);
		const divider = splitRow(lines[i + 1]);
		if (!head || !divider || !isDivider(divider)) continue;
		if (head.length !== wanted.length || head.some((h, index) => h.toLowerCase() !== wanted[index])) continue;
		const rows: string[][] = [];
		for (let end = i + 2; end < lines.length; end++) {
			const cells = splitRow(lines[end]);
			if (!cells) break;
			rows.push(cells);
		}
		return rows;
	}
	return null;
}

export interface ParsedTable {
	lines: Line[];
	problems: string[];
	/** False when the note has no table of lines yet. */
	found: boolean;
	/** The table has a column for the day a line was checked. */
	dated: boolean;
}

interface ReadTable extends ParsedTable {
	table: FoundTable | null;
	/** Per row of the table: its line, or null for a row without a label. */
	entries: (Line | null)[];
}

function readTable(text: string[], kind?: Kind): ReadTable {
	const table = findTable(text);
	if (!table) return { lines: [], problems: [], found: false, dated: false, table: null, entries: [] };
	const lines: Line[] = [];
	const entries: (Line | null)[] = [];
	const problems: string[] = [];
	const used = new Set<string>();
	const cell = (row: string[], field: Field) => {
		const at = table.fields.indexOf(field);
		return at === -1 ? "" : (row[at] ?? "");
	};
	for (const [index, row] of table.rows.entries()) {
		const label = cell(row, "label");
		if (!label) {
			entries.push(null);
			continue;
		}
		const cents = parseAmount(cell(row, "amount"));
		if (cents === null) problems.push(`"${label}" has no readable amount and counts as 0.`);
		const typeText = cell(row, "type");
		const type = parseType(typeText);
		if (kind === "balance" && typeText && !type) problems.push(`"${label}" has the type "${typeText}", which is neither asset nor debt; it counts as an asset.`);
		let key = slug(cell(row, "key")) || slug(label) || "line";
		if (used.has(key)) {
			let n = 2;
			while (used.has(`${key}-${n}`)) n++;
			problems.push(`"${label}" has the same key as another line; it counts as "${key}-${n}".`);
			key = `${key}-${n}`;
		}
		used.add(key);
		const line: Line = {
			key,
			label,
			category: cell(row, "category"),
			type: type ?? "asset",
			owner: cell(row, "owner"),
			cents: cents ?? 0,
			note: cell(row, "note"),
			sort: typeText,
			leeway: parseLeeway(cell(row, "leeway")),
			origin: cell(row, "source"),
			checked: parseDay(cell(row, "checked")),
			unit: cell(row, "unit"),
			stopped: parseMonth(cell(row, "stopped")),
			skipped: parseMonths(cell(row, "skipped")),
			once: isYes(cell(row, "once")),
			paid: isYes(cell(row, "paid")),
			interest: parseAmount(cell(row, "interest")),
			repayment: parseAmount(cell(row, "repayment")),
			provider: cell(row, "provider"),
			account: cell(row, "account"),
			every: parseEvery(cell(row, "every")),
			due: parseDue(cell(row, "due")),
			covers: parseCovers(cell(row, "covers")),
			cells: row,
			source: text[table.start + 2 + index],
		};
		if (kind && cell(row, "checked") && !line.checked) problems.push(`"${label}" has the check date "${cell(row, "checked")}", which is no date such as 2026-12-31; it counts as not checked.`);
		if (kind === "budget") {
			if (cell(row, "leeway") && !line.leeway) problems.push(`"${label}" has the leeway "${cell(row, "leeway")}", which is not one of ${LEEWAYS.join(", ")}; it counts as not labelled.`);
			if (cell(row, "stopped") && !line.stopped) problems.push(`"${label}" has stopped from "${cell(row, "stopped")}", which is no month such as 2027-02; it goes on counting.`);
			const every = cell(row, "every");
			if (every && !line.every && !EVERY_WORDS.month.includes(every.trim().toLowerCase())) problems.push(`"${label}" is paid every "${every}", which is not one of month, ${EVERIES.join(", ")}; it counts every month.`);
			if (cell(row, "due") && !line.due) problems.push(`"${label}" is paid in "${cell(row, "due")}", which names no month such as 4 or 1, 7; it is spread over the year.`);
			if (cell(row, "covers") && !line.covers) problems.push(`"${label}" covers "${cell(row, "covers")}", which is not "previous month", "next month", "previous quarter", "year" or months such as 2027-01 to 2027-06; it counts in the month it is paid.`);
			const unread = unreadMonths(cell(row, "skipped"));
			if (unread.length) problems.push(`"${label}" skips "${unread.join(", ")}", which is no month such as 2027-02; it counts then.`);
			for (const field of ["interest", "repayment"] as const) if (cell(row, field) && line[field] === null) problems.push(`"${label}" has no readable ${field}.`);
			if (!splitFits(line)) problems.push(`The interest and repayment of "${label}" do not fit in its amount and are ignored.`);
		}
		lines.push(line);
		entries.push(line);
	}
	return { lines, problems, found: true, dated: table.fields.includes("checked"), table, entries };
}

/**
 * The lines in a note's text. A row without a label is no line (and stays in
 * the note as it is); one without a readable amount is a problem. With
 * `kind` a balance also reports a type it does not know.
 */
export function parseLines(content: string, kind?: Kind): ParsedTable {
	const { lines, problems, found, dated } = readTable(content.split(/\r?\n/), kind);
	return { lines, problems, found, dated };
}

const escapeCell = (text: string) => cleanCell(text).replace(/\|/g, "\\|");

function fieldText(line: Line, field: Field, kind: Kind): string {
	switch (field) {
		case "label":
			return line.label;
		case "category":
			return line.category;
		case "type":
			return kind === "budget" ? (line.sort ?? "") : line.type;
		case "owner":
			return line.owner;
		case "amount":
			return storeAmount(line.cents);
		case "note":
			return line.note;
		case "key":
			return line.key;
		case "leeway":
			return line.leeway ?? "";
		case "source":
			return line.origin ?? "";
		case "checked":
			return line.checked ?? "";
		case "unit":
			return line.unit ?? "";
		case "stopped":
			return line.stopped ?? "";
		case "skipped":
			return line.skipped ?? "";
		case "once":
		case "paid":
			return line[field] ? "yes" : "";
		case "provider":
		case "account":
		case "due":
		case "covers":
			return line[field] ?? "";
		case "every":
			return line.every ?? "";
		case "interest":
		case "repayment": {
			const cents = line[field] ?? null;
			return cents === null ? "" : storeAmount(cents);
		}
	}
}

/** What a cell of the note reads as, in the form `fieldText` gives. */
function cellValue(cell: string, field: Field, kind: Kind): string {
	switch (field) {
		case "type":
			return kind === "budget" ? cell : (parseType(cell) ?? "asset");
		case "amount":
			return storeAmount(parseAmount(cell) ?? 0);
		case "key":
			return slug(cell);
		case "leeway":
			return parseLeeway(cell) ?? "";
		case "checked":
			return parseDay(cell);
		case "stopped":
			return parseMonth(cell);
		case "skipped":
			return parseMonths(cell);
		case "every":
			return parseEvery(cell) ?? "";
		case "due":
			return parseDue(cell);
		case "covers":
			return parseCovers(cell);
		case "once":
		case "paid":
			return isYes(cell) ? "yes" : "";
		case "interest":
		case "repayment": {
			const cents = parseAmount(cell);
			return cents === null ? "" : storeAmount(cents);
		}
		default:
			return cell;
	}
}

/**
 * The row of a line. A cell whose value did not change keeps the text the
 * note had (`1.250,00`, `tbd`, a type the plugin does not know), and a row
 * with no changed cell is the note's own text.
 */
function renderRow(fields: (Field | null)[], line: Line, columns: number, kind: Kind): string {
	const cells = fields.map((field, index) => {
		// A new column has no old text: what stood there is past the last header.
		const old = index < columns ? line.cells[index] : undefined;
		if (!field) return cleanCell(old ?? "");
		const value = cleanCell(fieldText(line, field, kind));
		if (old !== undefined && old !== "" && cellValue(old, field, kind) === value) return old;
		// What could not be read as a month stays in the cell.
		return field === "skipped" && old ? [value, ...unreadMonths(old)].filter(Boolean).join(", ") : value;
	});
	// Cells past the last header stay there.
	cells.push(...line.cells.slice(columns));
	if (line.source !== undefined && cells.length === line.cells.length && cells.every((c, i) => c === line.cells[i])) return line.source;
	return `| ${cells.map(escapeCell).join(" | ")} |`;
}

/** The columns of a new table: the usual ones, and the optional ones that some line fills. */
function columnsFor(kind: Kind, lines: Line[]): { field: Field; header: string }[] {
	return [...COLUMNS[kind], ...OPTIONAL_COLUMNS[kind].filter((c) => lines.some((l) => fieldText(l, c.field, kind) !== ""))];
}

const alignOf = (field: Field | null) => (field === "amount" || field === "interest" || field === "repayment" ? "---:" : "---");

function renderTable(kind: Kind, lines: Line[]): string[] {
	const columns = columnsFor(kind, lines);
	const fields = columns.map((c) => c.field);
	const out = [`| ${columns.map((c) => c.header).join(" | ")} |`, `| ${fields.map(alignOf).join(" | ")} |`];
	for (const line of lines) out.push(renderRow(fields, { ...line, cells: [], source: undefined }, -1, kind));
	return out;
}

/**
 * The note with its table replaced by `lines`; everything else stays byte for
 * byte, and so do the rows nobody changed. Columns the note has and the plugin
 * does not know are kept, as are rows without a label; columns the plugin
 * needs are added at the end, the optional ones only once a line fills them. A note without a table gets one before
 * `beforeHeading` (the Activity section has to stay last) or at the end.
 */
export function writeLines(content: string, kind: Kind, lines: Line[], beforeHeading = "Activity"): string {
	// Lines and their endings apart, so a note with mixed endings keeps them.
	const parts = content.split(/(\r?\n)/);
	const text = parts.filter((_, i) => i % 2 === 0);
	const eol = content.includes("\r\n") ? "\r\n" : "\n";
	const read = readTable(text);
	const table = read.table;
	if (table) {
		const headers = [...table.headers];
		const fields = [...table.fields];
		for (const column of columnsFor(kind, lines))
			if (!fields.includes(column.field)) {
				headers.push(column.header);
				fields.push(column.field);
			}
		const added = fields.length > table.fields.length;
		const out: string[] = [];
		if (added) {
			out.push(`| ${headers.map(escapeCell).join(" | ")} |`);
			out.push(`| ${fields.map((f, i) => table.divider[i] ?? alignOf(f)).join(" | ")} |`);
		} else out.push(text[table.start], text[table.start + 1]);
		// A row without a label stays behind the line it stood behind.
		const loose = new Map<string, string[]>();
		let anchor = "";
		for (const [index, entry] of read.entries.entries()) {
			if (entry) anchor = entry.key;
			else loose.set(anchor, [...(loose.get(anchor) ?? []), text[table.start + 2 + index]]);
		}
		const take = (key: string) => {
			out.push(...(loose.get(key) ?? []));
			loose.delete(key);
		};
		take("");
		for (const line of lines) {
			out.push(renderRow(fields, line, table.fields.length, kind));
			take(line.key);
		}
		for (const key of [...loose.keys()]) take(key);
		const own = parts[2 * table.start + 1] ?? eol;
		return parts.slice(0, 2 * table.start).join("") + out.join(own) + parts.slice(2 * table.end - 1).join("");
	}
	const rendered = renderTable(kind, lines);
	const at = text.findIndex((l) => l.trimEnd() === `## ${beforeHeading}`);
	if (at !== -1) {
		const head = text.slice(0, at);
		while (head.length && !head[head.length - 1].trim()) head.pop();
		return [...head, ...(head.length ? [""] : []), ...rendered, "", ...text.slice(at)].join(eol);
	}
	const head = [...text];
	while (head.length && !head[head.length - 1].trim()) head.pop();
	return [...head, ...(head.length ? [""] : []), ...rendered, ""].join(eol);
}

/** A key for a new line that no line of the snapshot uses yet. */
export function newKey(label: string, lines: Line[]): string {
	const base = slug(label) || "line";
	const used = new Set(lines.map((l) => l.key));
	if (!used.has(base)) return base;
	let n = 2;
	while (used.has(`${base}-${n}`)) n++;
	return `${base}-${n}`;
}

// --- Snapshots ---

export function parseKind(value: unknown): Kind | null {
	const text = typeof value === "string" ? value.trim().toLowerCase() : "";
	return text === "budget" || text === "balance" ? text : null;
}

/** Whether a note only shares the category: an event about money, without the property `finance`, a month or date, or a table of lines. */
function isOther(fm: Frontmatter, found: boolean): boolean {
	return !found && !text(fm.finance) && !text(fm.period) && !text(fm.date);
}

export function text(value: unknown): string {
	if (typeof value === "string") return value.trim();
	if (typeof value === "number") return String(value);
	if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
	return "";
}

const FRONTMATTER = /^\uFEFF?---\r?\n(?:[\s\S]*?\r?\n)??---(?:\r?\n|$)/;

/** The first `# ` heading under the properties, outside code; empty when there is none. */
export function titleOf(content: string): string {
	let fence: string | null = null;
	for (const line of content.replace(FRONTMATTER, "").split(/\r?\n/)) {
		const mark = /^\s*(`{3,}|~{3,})/.exec(line);
		if (mark) {
			if (fence === null) fence = mark[1][0];
			else if (fence === mark[1][0]) fence = null;
			continue;
		}
		if (fence === null && /^# \S/.test(line)) return line.slice(2).trim();
	}
	return "";
}

/** The note with its first `# ` heading (outside code) set to `title`; null when it has none. */
export function withTitle(content: string, title: string): string | null {
	const head = FRONTMATTER.exec(content)?.[0] ?? "";
	const parts = content.slice(head.length).split(/(\r?\n)/);
	let fence: string | null = null;
	for (let i = 0; i < parts.length; i += 2) {
		const mark = /^\s*(`{3,}|~{3,})/.exec(parts[i]);
		if (mark) {
			if (fence === null) fence = mark[1][0];
			else if (fence === mark[1][0]) fence = null;
			continue;
		}
		if (fence === null && /^# \S/.test(parts[i])) {
			parts[i] = `# ${cleanCell(title)}`;
			return head + parts.join("");
		}
	}
	return null;
}

/**
 * What a note is to this plugin, by `category`: a snapshot is a Bubble Vault
 * event record and the plugin knows its records by category, never by folder.
 * `bank` has no entry: bank months are written by another tool under its own
 * category and are known by `finance: bank`.
 */
export const RECORD_CATEGORIES: Readonly<Record<string, "budget" | "balance" | "series">> = {
	"finance-budget": "budget",
	"finance-balance": "balance",
	"finance-series": "series",
};

/** The category of a new snapshot of `kind`. */
export function categoryOfKind(kind: Kind): string {
	return `finance-${kind}`;
}

/**
 * The kind of note a frontmatter describes: its `category` when that is one of
 * ours, else its `finance` property, so a note without the category still counts.
 */
export function financeOf(fm: Frontmatter): unknown {
	const category = text(fm.category).toLowerCase();
	return Object.prototype.hasOwnProperty.call(RECORD_CATEGORIES, category) ? RECORD_CATEGORIES[category] : fm.finance;
}

/** The kind as the note's text has it (category, else `finance`), for a note the metadata cache has not read yet. */
export function kindInText(content: string): Kind | null {
	const head = FRONTMATTER.exec(content)?.[0] ?? "";
	const value = (key: string) => new RegExp(`^${key}:\\s*["']?([A-Za-z-]+)["']?\\s*(?:#.*)?$`, "m").exec(head)?.[1];
	return parseKind(financeOf({ category: value("category"), finance: value("finance") }));
}

export function parseStatus(value: unknown): Status {
	const status = text(value).toLowerCase();
	return status === "projection" || status === "scenario" ? status : "actual";
}

function isTrue(value: unknown): boolean {
	return value === true || ["true", "yes"].includes(text(value).toLowerCase());
}

/**
 * The snapshot in a note, or null when the note is none: it needs a `category`
 * of `finance-budget` or `finance-balance`, or else a `finance` property of
 * `budget` or `balance`. A snapshot without a usable `period` or
 * `date` is still shown, with a problem, at the start of time.
 */
export function toSnapshot(path: string, fm: Frontmatter, content: string): Snapshot | null {
	const kind = parseKind(financeOf(fm));
	if (!kind) return null;
	const parsed = parseLines(content, kind);
	if (isOther(fm, parsed.found)) return null;
	const problems = [...parsed.problems];
	if (!parsed.found) problems.push("This note has no table of lines yet.");
	const base = path.split("/").pop()?.replace(/\.md$/i, "") ?? path;
	const raw = text(kind === "budget" ? fm.period : fm.date);
	let at = raw;
	if (kind === "budget") {
		if (isDate(raw)) at = raw.slice(0, 7);
		if (!isMonth(at)) {
			problems.push(`The property "period" should be a month such as 2026-12.`);
			at = "";
		}
	} else if (!isDate(at)) {
		if (isMonth(raw)) at = `${raw}-01`;
		else {
			problems.push(`The property "date" should be a date such as 2026-12-31.`);
			at = "";
		}
	}
	return {
		path,
		kind,
		name: text(fm.name) || titleOf(content) || base,
		at,
		status: parseStatus(fm.status),
		partial: isTrue(fm.partial),
		lines: parsed.lines,
		dated: parsed.dated,
		problems,
	};
}

/**
 * In time order. For the same month a projection comes before an actual one,
 * so the actual one counts; then by name and path.
 */
export function sortSnapshots(snapshots: Snapshot[]): Snapshot[] {
	return [...snapshots].sort(
		(a, b) =>
			a.at.localeCompare(b.at) ||
			(a.status === b.status ? 0 : a.status === "projection" ? -1 : 1) ||
			a.name.localeCompare(b.name) ||
			a.path.localeCompare(b.path),
	);
}

/** The snapshots that make up the course of time: no scenarios and no incomplete ones. In time order. */
export function timeline(snapshots: Snapshot[]): Snapshot[] {
	return sortSnapshots(snapshots.filter((s) => s.status !== "scenario" && !s.partial));
}

/**
 * The snapshot `snapshot` is compared with: the one before it in the
 * timeline. A scenario or an incomplete snapshot is compared with the
 * timeline snapshot that counts just before its month or date.
 */
export function previousOf(snapshot: Snapshot, snapshots: Snapshot[]): Snapshot | null {
	const others = timeline(snapshots.filter((s) => s.kind === snapshot.kind && s.path !== snapshot.path));
	if (snapshot.status !== "scenario" && !snapshot.partial) {
		const sorted = sortSnapshots([...others, snapshot]);
		const at = sorted.findIndex((s) => s.path === snapshot.path);
		return at > 0 ? sorted[at - 1] : null;
	}
	const before = others.filter((s) => s.at <= snapshot.at);
	return before.length ? before[before.length - 1] : null;
}

// --- Names ---

/** The name without the home, car or person the line belongs to, when it starts with that: the heading above it says it already. */
export function shortName(line: Line): string {
	const unit = line.unit ?? "";
	if (!unit || !line.label.toLowerCase().startsWith(unit.toLowerCase())) return line.label;
	return /^\s*[·:–-]\s*(.+)$/.exec(line.label.slice(unit.length))?.[1] ?? line.label;
}

/** A line in a few words where no labels stand next to it: `Fastline · Fiber 1000`, `Caretta · Health insurance · Sam`. */
export function lineTitle(line: Line): string {
	const parts = [line.provider ?? "", shortName(line), line.owner].filter(Boolean);
	const words = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
	return parts.filter((p, i) => !parts.some((other, j) => j !== i && (words(other) === words(p) ? j < i : words(other).includes(words(p))))).join(" · ");
}

// --- Totals ---

/**
 * Where a budget line stands in the month. `reserve`: upkeep or depreciation
 * that was not paid; it costs something, but no money leaves the bank.
 */
export type Step = "income" | "fixed" | "living" | "later" | "saving" | "reserve";

const RESERVE_WORDS = { upkeep: ["upkeep", "maintenance", "onderhoud"], depreciation: ["depreciation", "afschrijving"] };

/** Whether a line is upkeep or depreciation, by its type; null for any other line. */
export function wearOf(line: Line): "upkeep" | "depreciation" | null {
	const word = (line.sort ?? "").trim().toLowerCase();
	return RESERVE_WORDS.upkeep.includes(word) ? "upkeep" : RESERVE_WORDS.depreciation.includes(word) ? "depreciation" : null;
}

const COVERS_WORDS: Record<string, string> = {
	"previous month": "previous month",
	"vorige maand": "previous month",
	"next month": "next month",
	"volgende maand": "next month",
	"previous quarter": "previous quarter",
	"vorig kwartaal": "previous quarter",
	year: "year",
	"calendar year": "year",
	jaar: "year",
	kalenderjaar: "year",
};

/** The months a payment is for: `previous month`, `next month`, `previous quarter`, `year` (the calendar year it is paid in), or months or days such as `2027-01 to 2027-06`; empty when it is none of these. */
export function parseCovers(text: string): string {
	const raw = text.trim().toLowerCase().replace(/\s+/g, " ");
	const word = Object.entries(COVERS_WORDS).find(([name]) => name === raw);
	if (word) return word[1];
	const ends = raw.split(/ (?:to|until|tot en met|t\/m) /);
	if (ends.length > 2) return "";
	const [from, to] = [ends[0], ends[ends.length - 1]];
	const fits = (isMonth(from) && isMonth(to)) || (isDate(from) && isDate(to));
	return !fits || from > to ? "" : from === to ? from : `${from} to ${to}`;
}

/** Whether the type says the line pays off a mortgage or a loan. */
export function isLoan(line: Line): boolean {
	return parseType(line.sort ?? "") === "debt";
}

/** Interest and repayment, where given, lie between nothing and the whole amount, also together. */
export function splitFits(line: Line): boolean {
	const parts = [line.interest ?? 0, line.repayment ?? 0];
	return parts.every((p) => p >= 0) && parts[0] + parts[1] <= Math.max(paymentOf(line), 0);
}

export function isSplit(line: Line): boolean {
	return (line.interest ?? null) !== null || (line.repayment ?? null) !== null;
}

/** The part of one payment that lowers a debt; 0 when it is not split or the split does not fit. */
export function repaymentOf(line: Line): number {
	if (!isSplit(line) || !splitFits(line)) return 0;
	return line.repayment ?? paymentOf(line) - (line.interest ?? 0);
}

/** The place of a line in the month: the category's role, refined by the line's own leeway and type. */
export function stepOf(line: Line, rules: CategoryRule[]): Step {
	const role = roleOf(line.category, rules);
	if (role === "income") return "income";
	// The interest of a split payment is a cost, also when the line is labelled as wealth.
	// Without such a label or type, an interest column on savings is the note's own, such as a rate.
	const interest = (line.leeway === "wealth" || isLoan(line)) && isSplit(line) && splitFits(line) && repaymentOf(line) < paymentOf(line);
	if ((role === "savings" || line.leeway === "wealth") && !interest) return "saving";
	if (wearOf(line) && !line.paid) return "reserve";
	if (line.leeway === "deferrable") return "later";
	return role === "living" || line.leeway === "target" ? "living" : "fixed";
}

/** Whether a line no longer counts in `month`. */
export function hasStopped(line: Line, month: string): boolean {
	return !!line.stopped && !!month && line.stopped <= month;
}

const monthList = (text: string | undefined) => (text ? text.split(", ") : []);

/** Whether a line takes part in `month`: it has not stopped and does not skip it. */
export function takesPart(line: Line, month: string): boolean {
	return !hasStopped(line, month) && !monthList(line.skipped).includes(month);
}

/**
 * The line with `month` switched on or off. Switched on after it stopped, it
 * goes on from there: the months between the stop and `month` stay off.
 */
export function withMonth(line: Line, month: string, on: boolean): Line {
	const skipped = new Set(monthList(line.skipped));
	let stopped = line.stopped;
	if (!on) skipped.add(month);
	else {
		if (stopped && stopped <= month) {
			for (let m = stopped; m < month; m = nextMonth(m)) skipped.add(m);
			stopped = "";
		}
		skipped.delete(month);
	}
	return { ...line, stopped, skipped: [...skipped].sort().join(", ") };
}

/** The lines a snapshot has in `month`, taking part or not: a one-off only in the snapshot's first month. */
export function linesOf(snapshot: Snapshot, month: string): Line[] {
	return snapshot.kind === "balance" ? snapshot.lines : snapshot.lines.filter((l) => month === snapshot.at || !l.once);
}

/** The lines that take part in `month`, each with what it pays then. */
export function countedIn(lines: Line[], month: string): Line[] {
	return lines.filter((l) => takesPart(l, month)).map((l) => (l.every && !l.once ? { ...l, cents: paidIn(l, month), payment: paymentOf(l) } : l));
}

/** The lines from `linesIn` with their share per month, to compare months: when a bill happens to be paid is no change. `payment` stays, so a split into interest and repayment still fits. */
export function averaged(lines: Line[]): Line[] {
	return lines.map((l) => (l.payment === undefined ? l : { ...l, cents: perMonth(l) }));
}

/** The lines of a snapshot that count in `month`, each with what it pays then. */
export function linesIn(snapshot: Snapshot, month: string): Line[] {
	return snapshot.kind === "balance" ? snapshot.lines : countedIn(linesOf(snapshot, month), month);
}

/** The lines for a copy that starts in `at`: for the same month all of them, for another without what stopped. */
export function linesFor(snapshot: Snapshot, at: string): Line[] {
	return copyLines(linesOf(snapshot, at).filter((l) => snapshot.kind === "balance" || at === snapshot.at || !hasStopped(l, at)));
}

/** The forecasts of a month: the one that counts, which may have started earlier, and the others made for it. */
export function forecastsOf(snapshots: Snapshot[], month: string): { counts: Snapshot | null; others: Snapshot[] } {
	const counts = budgetFor(snapshots, month);
	return { counts, others: snapshots.filter((s) => s.kind === "budget" && s.at === month && s.path !== counts?.path) };
}

/** The later forecasts with the same line, by key and name: where a change from here on has to be made as well. */
export function laterWith(snapshot: Snapshot, line: Line, snapshots: Snapshot[]): Snapshot[] {
	if (snapshot.status === "scenario" || snapshot.partial || !snapshot.at) return [];
	return timeline(snapshots).filter((s) => s.kind === snapshot.kind && s.status === "projection" && s.at > snapshot.at && s.lines.some((l) => l.key === line.key && l.label === line.label));
}

/** What a month pays for a line; the rest of a line only describes it. */
const PAY = ["cents", "every", "due", "interest", "repayment"] as const;

export interface LineChangePlan {
	/** The forecast that counts in the month: changed itself, or the start of a new one. */
	base: Snapshot;
	/** The lines of a new forecast for the month, or null when `base` starts in it or nothing depends on the month. */
	create: Line[] | null;
	/** The later forecasts that follow, each with its part of the change. */
	later: { snapshot: Snapshot; change: Partial<Line> }[];
	/** The first later month that already had something else, or is confirmed, and keeps it; else empty. */
	keeps: string;
}

/** Whether a line of `snapshot` can change from a month on: a scenario, or a forecast that does not count, only changes itself. */
export function changesByMonth(snapshot: Snapshot, snapshots: Snapshot[]): boolean {
	return snapshot.kind === "budget" && snapshot.at !== "" && budgetFor(snapshots, snapshot.at)?.path === snapshot.path;
}

/**
 * What has to be written so a line is different from `from` on. Earlier months
 * keep what they had, so a month in the middle of a forecast gets one of its
 * own. Later forecasts follow as long as they had the same; what was already
 * planned differently, or is confirmed, stays. `opened` is the line as it was
 * edited, which may be one of a later forecast: that one follows too. Returns a
 * sentence when it cannot be done.
 */
export function planLineChange(snapshots: Snapshot[], key: string, change: Partial<Line>, from: string, rules: CategoryRule[], opened?: Line): LineChangePlan | string {
	const base = budgetFor(snapshots, from);
	if (!base) return "No forecast counts in that month.";
	const old = base.lines.find((l) => l.key === key);
	if (!old) return "The forecast of that month does not have this line.";
	const changed = { ...old, ...change };
	const fields = Object.keys(change) as (keyof Line)[];
	const differs = (field: keyof Line) => field in change && (change[field] ?? "") !== (old[field] ?? "");
	if (!fields.some(differs)) return "Nothing is different in that month.";
	let create: Line[] | null = null;
	// A label that moves the line to another total, such as its category, changes what the month adds up to.
	const moves = stepOf(old, rules) !== stepOf(changed, rules) || isLoan(old) !== isLoan(changed);
	if (from !== base.at && (moves || ([...PAY, "provider", "once", "category", "paid", "covers"] as const).some(differs))) {
		if (old.once && changed.once) return "A one-off line only counts in the first month of its forecast.";
		if (hasStopped(changed, from)) return "The line has stopped by then.";
		// Kept in the copy whatever the old line says about stopping: the changed one decides.
		const kept = base.lines.map((l) => (l.key === key ? { ...l, stopped: "", once: false } : l));
		create = linesFor({ ...base, lines: kept }, from).map((l) => (l.key === key ? { ...changed, cells: [...changed.cells] } : l));
	}
	const later: LineChangePlan["later"] = [];
	let keeps = "";
	// A one-off belongs to one month.
	if (old.once || changed.once) return { base, create, later, keeps };
	const isPay = (field: keyof Line) => (PAY as readonly string[]).includes(field);
	// The amount, its rhythm and its split go together; every other field goes by itself.
	const pay = fields.filter(isPay);
	let open = [...(pay.length ? [pay] : []), ...fields.filter((f) => !isPay(f)).map((f) => [f])];
	for (const snapshot of timeline(snapshots.filter((s) => s.kind === "budget" && s.at > from && s.path !== base.path))) {
		const line = snapshot.lines.find((l) => l.key === key && (l.label === old.label || l.label === opened?.label));
		if (!line) continue;
		if (snapshot.status === "actual") {
			keeps ||= snapshot.at;
			break;
		}
		const follows = (group: (keyof Line)[], was: Line) => {
			const same = (field: keyof Line) => (line[field] ?? "") === (was[field] ?? "");
			if (group !== pay) return group.every(same);
			// Without a rhythm `due` may hold something of the user's own.
			const rhythm = was.every || line.every || change.every;
			return same("cents") && same("every") && (!rhythm || same("due")) && group.every(same);
		};
		const next = open.filter((group) => follows(group, old) || (opened && follows(group, opened)));
		if (next.length < open.length) keeps ||= snapshot.at;
		open = next;
		if (!open.length) break;
		const part = open.flat().filter((f) => (change[f] ?? "") !== (line[f] ?? ""));
		if (part.length) later.push({ snapshot, change: Object.fromEntries(part.map((f) => [f, change[f]])) });
	}
	return { base, create, later, keeps };
}

/** `base`, or `base 2` and so on when a snapshot already has that name. */
export function unusedName(base: string, snapshots: Snapshot[]): string {
	const taken = new Set(snapshots.map((s) => s.name.toLowerCase()));
	let name = base;
	for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
	return name;
}

/** The lines per home, car or person, in the order they appear; those without one last. */
export function byUnit(lines: Line[], homes: string[] = []): { unit: string; lines: Line[] }[] {
	const place = (unit: string) => (homes.includes(unit.toLowerCase()) ? homes.indexOf(unit.toLowerCase()) : homes.length);
	const groups = new Map<string, { unit: string; lines: Line[] }>();
	for (const line of lines) {
		const unit = line.unit ?? "";
		const group = groups.get(unit.toLowerCase());
		if (group) group.lines.push(line);
		else groups.set(unit.toLowerCase(), { unit, lines: [line] });
	}
	return [...groups.values()].sort((a, b) => Number(!a.unit) - Number(!b.unit) || place(a.unit) - place(b.unit));
}

/**
 * The lines of `before` to compare `snapshot` with. A one-off counts only when
 * both stand in the same month or in months next to each other: after that the
 * months between them had none.
 */
export function priorLines(before: Snapshot, snapshot: Snapshot): Line[] {
	const month = snapshot.at.slice(0, 7);
	return before.at.slice(0, 7) === month ? linesIn(before, before.at) : linesIn(before, shiftMonth(month, -1));
}

/**
 * What a forecast shown in `month` is compared with: the one that counts with
 * the month before, any other with the one that counts in the same month.
 */
export function comparedWith(shown: Snapshot, month: string, snapshots: Snapshot[]): { snapshot: Snapshot; month: string; lines: Line[] } | null {
	const counts = budgetFor(snapshots, month);
	const other = counts !== null && counts.path !== shown.path;
	const at = other ? month : shiftMonth(month, -1);
	const snapshot = other ? counts : budgetFor(snapshots, at);
	return snapshot && { snapshot, month: at, lines: linesIn(snapshot, at) };
}

export interface BudgetTotals {
	income: number;
	/** Everything paid that is neither savings nor living. */
	expenses: number;
	savings: number;
	/** The chosen budget for daily living. */
	living: number;
	/** Income minus fixed costs and savings: what is there for daily living. */
	free: number;
	/** `free` minus the living budget. */
	left: number;
}

/** What the lines do on the bank: unpaid upkeep and depreciation stay out. */
export function budgetTotals(lines: Line[], rules: CategoryRule[]): BudgetTotals {
	const sum: Record<Step, number> = { income: 0, fixed: 0, living: 0, later: 0, saving: 0, reserve: 0 };
	for (const line of lines) sum[stepOf(line, rules)] += line.cents;
	const expenses = sum.fixed + sum.later;
	const free = sum.income - expenses - sum.saving;
	return { income: sum.income, expenses, savings: sum.saving, living: sum.living, free, left: free - sum.living };
}

export interface BalanceTotals {
	assets: number;
	debts: number;
	net: number;
}

export function balanceTotals(lines: Line[]): BalanceTotals {
	let assets = 0;
	let debts = 0;
	for (const line of lines)
		if (line.type === "debt") debts += line.cents;
		else assets += line.cents;
	return { assets, debts, net: assets - debts };
}

/** The totals as properties of the note, so Bases and search can use them. */
export function totalProperties(kind: Kind, lines: Line[], rules: CategoryRule[]): Record<string, number> {
	if (kind === "budget") {
		const t = budgetTotals(lines, rules);
		return { income: amountNumber(t.income), expenses: amountNumber(t.expenses), savings: amountNumber(t.savings), free: amountNumber(t.free) };
	}
	const t = balanceTotals(lines);
	return { assets: amountNumber(t.assets), debts: amountNumber(t.debts), net_worth: amountNumber(t.net) };
}

/** The sum per category, in the order of `order`. */
export function byCategory(lines: Line[], order: string[]): { category: string; cents: number; lines: Line[] }[] {
	const groups = new Map<string, { category: string; cents: number; lines: Line[] }>();
	for (const name of order) groups.set(name.toLowerCase(), { category: name, cents: 0, lines: [] });
	for (const line of lines) {
		const id = line.category.toLowerCase();
		let group = groups.get(id);
		if (!group) {
			group = { category: line.category, cents: 0, lines: [] };
			groups.set(id, group);
		}
		group.cents += line.cents;
		group.lines.push(line);
	}
	return [...groups.values()].filter((g) => g.lines.length > 0);
}

// --- Series ---

export interface MonthPoint {
	month: string;
	/** The snapshot that counts for this month; null for a gap, months in which nothing counts. */
	snapshot: Snapshot | null;
	/** True in the first month of a snapshot. */
	starts: boolean;
	/** For a gap: its last month. A gap is one point, however long. */
	through?: string;
}

/** Between two snapshots a budget counts for at most this many months; then nobody knows. */
export const BUDGET_CARRY = 12;

/**
 * One point per month, from the first snapshot's month to the last one's or
 * `until` (the current month), whichever is later. A snapshot counts until
 * the next one starts, for at most a year: the months after that, up to the
 * next snapshot, are one gap point. The latest snapshot counts until `until`.
 * Scenarios and incomplete snapshots do not count. At most `limit` points,
 * the latest.
 */
export function budgetSeries(snapshots: Snapshot[], until: string, limit = 600): MonthPoint[] {
	const sorted = timeline(snapshots.filter((s) => s.kind === "budget" && s.at));
	if (!sorted.length) return [];
	const last = sorted[sorted.length - 1].at;
	const end = isMonth(until) && until > last ? until : last;
	const points: MonthPoint[] = [];
	let index = 0;
	for (let month = sorted[0].at; month <= end; month = nextMonth(month)) {
		let starts = false;
		while (index + 1 < sorted.length && sorted[index + 1].at <= month) index++;
		if (sorted[index].at === month) starts = true;
		const next = sorted[index + 1];
		if (next && monthsBetween(sorted[index].at, month) >= BUDGET_CARRY) {
			const through = previousMonth(next.at);
			points.push({ month, snapshot: null, starts: false, through });
			month = through;
			continue;
		}
		points.push({ month, snapshot: sorted[index], starts });
	}
	return points.slice(-limit);
}

export function monthsBetween(from: string, to: string): number {
	const [fy, fm] = from.split("-").map(Number);
	const [ty, tm] = to.split("-").map(Number);
	return (ty - fy) * 12 + tm - fm;
}

function previousMonth(month: string): string {
	const [y, m] = month.split("-").map(Number);
	return m === 1 ? `${String(y - 1).padStart(4, "0")}-12` : `${String(y).padStart(4, "0")}-${String(m - 1).padStart(2, "0")}`;
}

/**
 * The budget snapshot that counts for `month` by the rule of the chart: the
 * latest one that started, until the next one starts, for at most a year when
 * a later one follows. Null before the first one and in a gap.
 */
export function budgetFor(snapshots: Snapshot[], month: string): Snapshot | null {
	const sorted = timeline(snapshots.filter((s) => s.kind === "budget" && s.at));
	let index = -1;
	while (index + 1 < sorted.length && sorted[index + 1].at <= month) index++;
	if (index === -1) return null;
	if (index + 1 < sorted.length && monthsBetween(sorted[index].at, month) >= BUDGET_CARRY) return null;
	return sorted[index];
}

/** The budget snapshot that counts for `month`, or null before the first one. */
export function effectiveBudget(snapshots: Snapshot[], month: string): Snapshot | null {
	const sorted = timeline(snapshots.filter((s) => s.kind === "budget" && s.at && s.at <= month));
	return sorted.length ? sorted[sorted.length - 1] : null;
}

// --- Differences ---

export interface LineChange {
	key: string;
	label: string;
	category: string;
	/** Null when the line is new. */
	before: number | null;
	/** Null when the line is gone. */
	after: number | null;
	/** `after - before`, with a missing side as 0. */
	delta: number;
}

/** What changed from `before` to `after` per month, by key: new, gone and changed lines, largest change first. */
export function diffLines(before: Line[], after: Line[]): LineChange[] {
	const old = new Map(averaged(before).map((l) => [l.key, l]));
	const changes: LineChange[] = [];
	for (const line of averaged(after)) {
		const was = old.get(line.key);
		old.delete(line.key);
		if (!was) changes.push({ key: line.key, label: lineTitle(line), category: line.category, before: null, after: line.cents, delta: line.cents });
		else if (was.cents !== line.cents) changes.push({ key: line.key, label: lineTitle(line), category: line.category, before: was.cents, after: line.cents, delta: line.cents - was.cents });
	}
	for (const line of old.values()) changes.push({ key: line.key, label: lineTitle(line), category: line.category, before: line.cents, after: null, delta: -line.cents });
	return changes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.label.localeCompare(b.label));
}

export interface CompareRow {
	key: string;
	label: string;
	category: string;
	type: PositionType;
	/** One amount per snapshot; null where the snapshot has no such line. */
	cents: (number | null)[];
}

/** Every line of `snapshots` side by side with its amount per month, by key; the label and category of the latest snapshot that has the line. */
export function compareRows(snapshots: Snapshot[]): CompareRow[] {
	const rows = new Map<string, CompareRow>();
	for (const [index, snapshot] of snapshots.entries())
		for (const line of averaged(linesIn(snapshot, snapshot.at))) {
			let row = rows.get(line.key);
			if (!row) {
				row = { key: line.key, label: lineTitle(line), category: line.category, type: line.type, cents: snapshots.map(() => null) };
				rows.set(line.key, row);
			}
			row.label = lineTitle(line);
			row.category = line.category;
			row.type = line.type;
			row.cents[index] = line.cents;
		}
	return [...rows.values()];
}

// --- Balances of one position over time ---

export interface BalancePoint {
	/** `YYYY-MM-DD`. */
	date: string;
	cents: number;
	note: string;
	/** The note the balance comes from. */
	path: string;
}

/** A note with the balances of one position on a row of dates: `finance: series`. */
export interface BalanceSeries {
	path: string;
	key: string;
	label: string;
	type: PositionType;
	group: string;
	owner: string;
	points: BalancePoint[];
	problems: string[];
}

const SERIES_DATE = ["date", "datum", "day", "dag"];
const SERIES_AMOUNT = ["amount", "balance", "bedrag", "saldo"];
const SERIES_NOTE = ["note", "notes", "notitie", "toelichting"];

export function isSeries(value: unknown): boolean {
	return text(value).toLowerCase() === "series";
}

/**
 * The balance series in a note, or null when the note is none: it needs
 * `finance: series`. Its first table with a date and an amount column holds
 * the balances; a month (`2024-03`) counts as its last day.
 */
export function toSeries(path: string, fm: Frontmatter, content: string): BalanceSeries | null {
	if (!isSeries(financeOf(fm))) return null;
	const base = path.split("/").pop()?.replace(/\.md$/i, "") ?? path;
	const label = text(fm.name) || titleOf(content) || base;
	const problems: string[] = [];
	const points: BalancePoint[] = [];
	const lines = content.split(/\r?\n/);
	let found = false;
	let fence: string | null = null;
	for (let i = frontmatterLines(lines); i < lines.length - 1 && !found; i++) {
		const mark = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
		if (mark) {
			if (fence === null) fence = mark[1][0];
			else if (fence === mark[1][0]) fence = null;
			continue;
		}
		if (fence !== null) continue;
		const headers = splitRow(lines[i]);
		const divider = splitRow(lines[i + 1]);
		if (!headers || !divider || !isDivider(divider)) continue;
		const names = headers.map((h) => h.toLowerCase());
		const dateAt = names.findIndex((h) => SERIES_DATE.includes(h));
		const amountAt = names.findIndex((h) => SERIES_AMOUNT.includes(h));
		const noteAt = names.findIndex((h) => SERIES_NOTE.includes(h));
		if (dateAt === -1 || amountAt === -1) continue;
		found = true;
		for (let row = i + 2; row < lines.length; row++) {
			const cells = splitRow(lines[row]);
			if (!cells) break;
			const raw = cells[dateAt] ?? "";
			if (!raw && !(cells[amountAt] ?? "")) continue;
			const date = isDate(raw) ? raw : isMonth(raw) ? lastDay(raw) : "";
			const cents = parseAmount(cells[amountAt] ?? "");
			if (!date || cents === null) {
				problems.push(`The row "${raw || "no date"}" has no readable date or amount and is left out.`);
				continue;
			}
			points.push({ date, cents, note: noteAt === -1 ? "" : (cells[noteAt] ?? ""), path });
		}
	}
	if (!found) problems.push("This note has no table with a date and an amount yet.");
	points.sort((a, b) => a.date.localeCompare(b.date));
	return {
		path,
		key: slug(text(fm.key)) || slug(label) || "position",
		label,
		type: parseType(text(fm.type)) ?? "asset",
		group: text(fm.group),
		owner: text(fm.owner),
		points,
		problems,
	};
}

/** The last day of `month` (`YYYY-MM`). */
export function lastDay(month: string): string {
	const [y, m] = month.split("-").map(Number);
	return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

export interface PositionTrend {
	key: string;
	label: string;
	type: PositionType;
	group: string;
	owner: string;
	/** In time order, one per day. */
	points: BalancePoint[];
}

/**
 * Every position with its balances over time, by key: from the balance
 * snapshots that say how it was (also the incomplete ones, never projections
 * or scenarios) and from the balance series. On one day a snapshot's amount
 * counts over a series'. The name, group and owner are those of the latest
 * snapshot that has the position, else of its series.
 */
export function positionTrends(snapshots: Snapshot[], series: BalanceSeries[]): PositionTrend[] {
	const trends = new Map<string, PositionTrend & { days: Map<string, BalancePoint>; named: boolean }>();
	const get = (key: string, from: { label: string; type: PositionType; group: string; owner: string }) => {
		let trend = trends.get(key);
		if (!trend) {
			trend = { key, label: from.label, type: from.type, group: from.group, owner: from.owner, points: [], days: new Map(), named: false };
			trends.set(key, trend);
		}
		return trend;
	};
	for (const one of series) {
		const trend = get(one.key, one);
		for (const point of one.points) trend.days.set(point.date, point);
	}
	for (const snapshot of sortSnapshots(snapshots.filter((s) => s.kind === "balance" && s.status === "actual" && s.at)))
		for (const line of snapshot.lines) {
			const from = { label: line.label, type: line.type, group: line.category, owner: line.owner };
			const trend = get(line.key, from);
			Object.assign(trend, from, { named: true });
			trend.days.set(snapshot.at, { date: snapshot.at, cents: line.cents, note: snapshot.name, path: snapshot.path });
		}
	return [...trends.values()].map(({ days, named: _named, ...trend }) => ({ ...trend, points: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)) }));
}

/** What is known at the end of one month: the last balance of every position, summed. */
export interface EstimatePoint {
	/** The last day of the month. */
	date: string;
	assets: number;
	debts: number;
	net: number;
	/** How many positions count in it. */
	positions: number;
}

/** A month is left out when the positions known cover less than this share of the assets, or of the debts, of the nearest complete snapshot. */
export const ESTIMATE_COVERAGE = 0.75;

function nearest(snapshots: Snapshot[], date: string): Snapshot | null {
	const day = (d: string) => Date.parse(`${d}T00:00:00Z`);
	let best: Snapshot | null = null;
	for (const s of snapshots) if (!best || Math.abs(day(s.at) - day(date)) < Math.abs(day(best.at) - day(date))) best = s;
	return best;
}

/** How long a balance keeps counting after it was noted. */
export const ESTIMATE_MONTHS = 24;

/**
 * Net worth per month from everything that was noted: the last known balance
 * of every position, from complete and incomplete snapshots and from balance
 * notes. A balance counts for two years. A position that a later complete
 * snapshot no longer lists stops there, until it is noted again. A month in
 * which too little is known, measured against the nearest complete snapshot,
 * is left out.
 */
export function netWorthEstimate(snapshots: Snapshot[], series: BalanceSeries[]): EstimatePoint[] {
	const trends = positionTrends(snapshots, series).filter((t) => t.points.length);
	if (!trends.length) return [];
	const complete = timeline(snapshots.filter((s) => s.kind === "balance" && s.status === "actual" && s.at));
	const first = trends.map((t) => t.points[0].date).sort()[0];
	const last = trends.map((t) => t.points[t.points.length - 1].date).sort().pop() ?? first;
	const out: EstimatePoint[] = [];
	for (let month = first.slice(0, 7); month <= last.slice(0, 7) && out.length < 1200; month = shiftMonth(month, 1)) {
		const end = lastDay(month);
		const oldest = shiftMonth(month, -ESTIMATE_MONTHS);
		let whole: Snapshot | null = null;
		for (const s of complete) if (s.at <= end) whole = s;
		const point: EstimatePoint = { date: end, assets: 0, debts: 0, net: 0, positions: 0 };
		const counted = new Set<string>();
		for (const trend of trends) {
			let known: BalancePoint | null = null;
			for (const p of trend.points) {
				if (p.date > end) break;
				known = p;
			}
			if (!known || known.date.slice(0, 7) <= oldest) continue;
			if (whole && known.date < whole.at && !whole.lines.some((l) => l.key === trend.key)) continue;
			if (trend.type === "debt") point.debts += known.cents;
			else point.assets += known.cents;
			point.positions++;
			counted.add(trend.key);
		}
		point.net = point.assets - point.debts;
		if (!point.positions) continue;
		// Too little known to call it net worth: of what the nearest complete snapshot owns, or of what it owes,
		// less than the share below is covered.
		const near = whole && whole.at.slice(0, 7) === month ? whole : nearest(complete, end);
		const thin = (["asset", "debt"] as PositionType[]).some((type) => {
			const lines = near?.lines.filter((l) => l.type === type) ?? [];
			const total = lines.reduce((sum, l) => sum + Math.abs(l.cents), 0);
			const covered = lines.filter((l) => counted.has(l.key)).reduce((sum, l) => sum + Math.abs(l.cents), 0);
			return total > 0 && covered / total < ESTIMATE_COVERAGE;
		});
		if (thin) continue;
		out.push(point);
	}
	return out;
}

/** The snapshot that counts today, else the first one ahead; `snapshots` in time order and not empty. */
export function currentOf(snapshots: Snapshot[], today: string): Snapshot {
	const at = snapshots[0].kind === "budget" ? today.slice(0, 7) : today;
	const past = snapshots.filter((s) => s.at <= at);
	return past.length ? past[past.length - 1] : snapshots[0];
}

// --- New snapshots ---

/** The lines of a copy: same keys, labels and amounts, without cells of unknown columns shifting. */
export function copyLines(lines: Line[]): Line[] {
	return lines.map((l) => ({ ...l, cells: [...l.cells] }));
}

/** A complete table for a new note. */
export function newTable(kind: Kind, lines: Line[]): string {
	return renderTable(kind, lines).join("\n");
}

/** `2026-12` → `December 2026`; a date → `31 December 2026`. */
export function atLabel(at: string, locale?: string): string {
	if (isMonth(at)) {
		const [y, m] = at.split("-").map(Number);
		return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
	}
	if (isDate(at)) {
		const [y, m, d] = at.split("-").map(Number);
		return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
	}
	return "No date";
}

/** `Dec` or `Dec 26` for an axis. */
export function shortMonth(month: string, withYear: boolean, locale?: string): string {
	const [y, m] = month.split("-").map(Number);
	const name = new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
	return withYear ? `${name} ${String(y).slice(2)}` : name;
}

export function formatMoney(cents: number, currency: string, locale?: string, whole = false): string {
	try {
		return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: whole ? 0 : 2, minimumFractionDigits: whole ? 0 : 2 }).format(cents / 100);
	} catch {
		return `${currency} ${storeAmount(cents)}`;
	}
}

/** `+€ 150` or `−€ 20`; empty for no change. */
export function formatDelta(cents: number, currency: string, locale?: string, whole = false): string {
	if (cents === 0 || (whole && Math.abs(cents) < 50)) return "";
	return `${cents > 0 ? "+" : "−"}${formatMoney(Math.abs(cents), currency, locale, whole)}`;
}

/** The snapshot a year is measured from: the last one on or before January 1st when it is at most three months old, else the first of that year. Null when that is the snapshot itself or nothing. */
export function yearStart(snapshot: Snapshot, line: Snapshot[]): Snapshot | null {
	if (!isDate(snapshot.at)) return null;
	const year = Number(snapshot.at.slice(0, 4));
	const dated = line.filter((s) => s.at && !s.partial && s.at < snapshot.at);
	const before = dated.filter((s) => s.at <= `${year}-01-01` && s.at >= `${year - 1}-10-01`).pop();
	return before ?? dated.find((s) => s.at > `${year}-01-01`) ?? null;
}
