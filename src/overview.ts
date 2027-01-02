import { setIcon, type App } from "obsidian";
import { aheadOf, CHECK_MONTHS, checkState, hasMore, labelGaps, monthFlow, needsLeeway, needsSplit, sourceParts, spendingOf, yearFlow, yearsOf, type Effect, type Ahead, type Flow, type MonthFlow, type YearFlow } from "./flows.ts";
import { LineModal } from "./modals.ts";
import { atLabel, balanceTotals, byCategory, byUnit, categoryOrder, currentOf, dateKey, hasStopped, lineTitle, netWorthEstimate, perMonth, takesPart, isMonth, isLoan, isSplit, LEEWAY_LABEL, repaymentOf, splitFits, shiftMonth, shortMonth, timeline, wearOf, type Kind, type Line, type PositionType, type Snapshot, type Step } from "./model.ts";
import { HistoryModal } from "./history-modal.ts";
import { categoryColour, lineChart, stackedBars, tipRow, type LinePoint } from "./charts.ts";
import { chip, screenHead, stepper, switcher } from "./head.ts";
import { coversLabel, rhythm } from "./labels.ts";
import { homesOf, inOrder } from "./order.ts";
import { savingsYear } from "./savings.ts";
import { yearBar } from "./year.ts";
import type MoneySnapshots from "./main.ts";

/** The three ways to look at the same money. */
export type Lens = "liquidity" | "costs" | "wealth";

/** Where the reader is: each step down fills the next field. */
export interface Nav {
	lens: Lens | null;
	year: string | null;
	month: string | null;
	/** A step of the month, or for wealth `asset` or `debt`. */
	step: string | null;
	category: string | null;
	/** The key of a line. */
	line: string | null;
}

export const HOME: Nav = { lens: null, year: null, month: null, step: null, category: null, line: null };

export const LENS_INFO: Record<Lens, { label: string; icon: string }> = {
	liquidity: { label: "In and out", icon: "wallet" },
	costs: { label: "Real costs", icon: "receipt" },
	wealth: { label: "Net worth", icon: "landmark" },
};

const STEP_INFO: Record<Step, { label: string; icon: string }> = {
	income: { label: "Comes in", icon: "arrow-down-to-line" },
	fixed: { label: "Fixed costs", icon: "house" },
	living: { label: "Living", icon: "shopping-basket" },
	later: { label: "Extras", icon: "gift" },
	saving: { label: "Savings and investing", icon: "piggy-bank" },
	reserve: { label: "Upkeep and depreciation", icon: "wrench" },
};
const LENS_STEPS: Record<"liquidity" | "costs", Step[]> = {
	liquidity: ["income", "fixed", "living", "later", "saving"],
	costs: ["fixed", "living", "later", "reserve"],
};

const TYPE_INFO: Record<PositionType, { label: string; icon: string }> = {
	asset: { label: "Assets", icon: "vault" },
	debt: { label: "Debts", icon: "hand-coins" },
};

/** A place from a saved layout; anything that makes no sense ends the way down there. */
export function parseNav(value: unknown): Nav {
	const raw = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
	const nav: Nav = { ...HOME };
	if (raw.lens !== "liquidity" && raw.lens !== "costs" && raw.lens !== "wealth") return nav;
	nav.lens = raw.lens;
	if (nav.lens === "wealth") {
		if (raw.step !== "asset" && raw.step !== "debt") return nav;
	} else {
		if (typeof raw.year !== "string" || !/^\d{4}$/.test(raw.year)) return nav;
		nav.year = raw.year;
		if (typeof raw.month !== "string" || !isMonth(raw.month) || !raw.month.startsWith(raw.year)) return nav;
		nav.month = raw.month;
		if (!LENS_STEPS[nav.lens].includes(raw.step as Step)) return nav;
	}
	nav.step = raw.step as string;
	if (typeof raw.category !== "string") return nav;
	nav.category = raw.category;
	if (typeof raw.line === "string") nav.line = raw.line;
	return nav;
}

interface BlockOptions {
	label: string;
	icon?: string;
	value: string;
	/** Money that is short: shown in red, with a word next to it. */
	short?: boolean;
	sub?: string[];
	cls?: string;
	run: () => void;
}

/** The overview: start, year, month and the way down to one line. */
export class Overview {
	private readonly today = dateKey(new Date());
	private readonly budgets: Snapshot[];
	private readonly balances: Snapshot[];

	constructor(
		private readonly app: App,
		private readonly plugin: MoneySnapshots,
		private nav: Nav,
		private readonly go: (nav: Nav) => void,
		private readonly openTab: (kind: Kind, screen?: "dashboard" | "snapshots") => void,
		private readonly openMonth: (month: string, perspective: "liquidity" | "costs") => void,
	) {
		this.budgets = timeline(plugin.snapshots("budget")).filter((s) => s.at);
		this.balances = timeline(plugin.snapshots("balance")).filter((s) => s.at);
	}

	/** An edit can move a line to another step or category: the way down then follows the line. */
	private follow(): void {
		const { lens, month, step, category, line: key } = this.nav;
		if (key === null || !lens) return;
		const here = (c: string) => c.toLowerCase() === (category ?? "").toLowerCase();
		if (lens === "wealth") {
			const lines = this.balances.length ? currentOf(this.balances, this.today).lines.filter((l) => l.key === key) : [];
			if (lines.length && !lines.some((l) => l.type === step && here(l.category))) this.nav = { ...this.nav, step: lines[0].type, category: lines[0].category };
			return;
		}
		const effects = (month ? monthFlow(this.budgets, month, this.rules)?.effects ?? [] : []).filter((e) => e.line.key === key);
		const shown = (e: Effect) => lens === "liquidity" || e.cost !== 0 || e.line.cents === 0;
		if (!effects.length || effects.some((e) => e.step === step && here(e.line.category) && shown(e))) return;
		const to = effects[0];
		// Not every step has a place in both perspectives.
		const other = lens === "costs" ? "liquidity" : "costs";
		this.nav = { ...this.nav, lens: LENS_STEPS[lens].includes(to.step) && shown(to) ? lens : other, step: to.step, category: to.line.category };
	}

	render(body: HTMLElement): void {
		this.follow();
		const el = body.createDiv({ cls: ["fm-overview", this.nav.lens ? `is-${this.nav.lens}` : ""] });
		const nav = this.nav;
		if (!nav.lens) this.start(el);
		else if (nav.lens === "wealth") this.wealth(el);
		else if (!nav.year) this.year(el, nav.lens, this.today.slice(0, 4));
		else if (!nav.month) this.year(el, nav.lens, nav.year);
		else this.month(el, nav.lens, nav.month);
	}

	// --- Shared pieces ---

	private get rules() {
		return this.plugin.settings.categories;
	}

	private money(cents: number, whole = false): string {
		// Rounding to whole amounts never gives a minus zero.
		return this.plugin.money(whole && Math.abs(cents) < 50 ? 0 : cents, whole);
	}

	private to(change: Partial<Nav>): void {
		this.go({ ...this.nav, ...change });
	}

	private monthName(month: string): string {
		return new Intl.DateTimeFormat(this.plugin.locale, { month: "long", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
	}

	private block(parent: HTMLElement, o: BlockOptions): HTMLElement {
		const block = parent.createEl("button", { cls: ["fm-block", o.cls ?? "", o.short ? "is-short" : ""], attr: { type: "button" } });
		const head = block.createSpan({ cls: "fm-block-head" });
		if (o.icon) setIcon(head.createSpan({ cls: "fm-block-icon" }), o.icon);
		head.createSpan({ cls: "fm-block-label", text: o.label });
		block.createSpan({ cls: "fm-block-value", text: o.value });
		for (const text of o.sub ?? []) block.createSpan({ cls: "fm-block-sub", text });
		block.addEventListener("click", o.run);
		return block;
	}

	/** The way back up, the title and the tools of a screen. */
	private head(el: HTMLElement, title: string, hint?: string): HTMLElement {
		const nav = this.nav;
		const crumbs = el.createEl("nav", { cls: "fm-crumbs" });
		const crumb = (label: string, to: Nav) => {
			const button = crumbs.createEl("button", { cls: "fm-crumb", text: label, attr: { type: "button" } });
			button.addEventListener("click", () => this.go(to));
			setIcon(crumbs.createSpan({ cls: "fm-crumb-sep", attr: { "aria-hidden": "true" } }), "chevron-right");
		};
		crumb("Overview", HOME);
		if (nav.lens === "wealth") {
			const top = { ...HOME, lens: nav.lens };
			if (nav.step !== null) crumb(LENS_INFO.wealth.label, top);
			if (nav.line !== null) crumb(nav.category || "No group", { ...nav, line: null });
		} else if (nav.lens && nav.month) {
			const year = { ...HOME, lens: nav.lens, year: nav.year };
			crumb(`${LENS_INFO[nav.lens].label} ${nav.year}`, year);
			if (nav.step) crumb(this.monthName(nav.month), { ...year, month: nav.month });
			if (nav.category !== null) crumb(STEP_INFO[nav.step as Step].label, { ...nav, category: null, line: null });
			if (nav.line !== null) crumb(nav.category || "No category", { ...nav, line: null });
		}
		crumbs.createSpan({ cls: "fm-crumb is-here", text: title, attr: { "aria-current": "page" } });
		return this.top(el, title, hint);
	}

	/** The title takes the focus when the reader comes from somewhere else. */
	private top(el: HTMLElement, title: string, hint = ""): HTMLElement {
		const head = screenHead(el, title, hint);
		head.title.addClass("fm-over-title");
		return head.tools;
	}

	/** Earlier and later, and the other way to look at the same time. */
	private tools(el: HTMLElement, lens: "liquidity" | "costs", before: Partial<Nav> | null, after: Partial<Nav> | null, unit: string): void {
		switcher(el, "Perspective", (["liquidity", "costs"] as const).map((id) => ({ id, label: LENS_INFO[id].label })), lens, (one) => this.to({ lens: one, step: null, category: null, line: null }));
		const step = (to: Partial<Nav> | null) => (to ? () => this.to(to) : null);
		stepper(el, unit, step(before), step(after));
	}

	private nothing(el: HTMLElement, text: string): void {
		el.createDiv({ cls: "fm-muted", text });
	}

	// --- Start ---

	private start(el: HTMLElement): void {
		const month = this.today.slice(0, 7);
		// Before the first snapshot there is no month to show yet: the first one ahead stands in.
		const flow = monthFlow(this.budgets, month, this.rules) ?? (this.budgets.length ? monthFlow(this.budgets, currentOf(this.budgets, this.today).at, this.rules) : null);
		const shown = this.nav.year ?? (flow?.month ?? month).slice(0, 4);
		this.top(el, `Overview ${shown}`, "What comes in, what goes out and what is left, by the forecast");
		const grid = el.createDiv({ cls: "fm-blocks is-start" });
		const year = yearFlow(this.budgets, shown, this.rules);
		const known = year.months.flatMap((m) => (m.flow ? [m.flow] : []));
		const more = known.some(hasMore);
		// The year on screen, and of this year also the month we are in.
		const now = known.find((f) => f.month === month);
		const at = now ? this.monthName(month) : "";
		const some = known.length && known.length < 12 ? [`over ${this.count(known.length, "month")}`] : [];
		const amount = (o: BlockOptions, cents: number, sub: string[]) =>
			this.block(grid, { ...o, value: known.length ? this.money(cents, true) : "–", sub: known.length ? [...some, ...sub] : [this.budgets.length ? "No budget snapshot counts in this year" : "No budget snapshot yet"], run: () => (known.length ? this.go({ ...HOME, lens: "liquidity", year: shown }) : this.openTab("budget")) });
		const block = (label: string, icon: string, cls: string): BlockOptions => ({ label, icon, cls, value: "", run: () => undefined });
		amount(block("Comes in", "arrow-down-to-line", "is-wealth"), year.sum.income, now ? [`${this.money(now.income, true)} in ${at}`] : []);
		amount(block("Goes out", "arrow-up-from-line", "is-costs"), year.sum.out, now ? [`${this.money(now.out, true)} in ${at}`] : []);
		amount({ ...block(more ? "Left over" : "Left after fixed costs", "wallet", "is-liquidity"), short: year.sum.free < 0 }, year.sum.free, now ? [`${this.money(now.free, true)} in ${at}`] : []);
		const balance = this.balances.length ? currentOf(this.balances, this.today) : null;
		this.block(grid, {
			...LENS_INFO.wealth,
			value: balance ? this.money(balanceTotals(balance.lines).net, true) : "–",
			sub: balance ? ["What you own minus what you owe", atLabel(balance.at, this.plugin.locale)] : ["No assets and debts snapshot yet"],
			run: balance ? () => this.go({ ...HOME, lens: "wealth" }) : () => this.openTab("balance"),
		});
		if (this.budgets.length || this.plugin.bankMonths().length) yearBar(el, this.plugin, shown, null, (to) => this.openMonth(to, "liquidity"), (to) => this.go({ ...HOME, year: to }));
		this.dashboard(el, shown, month);
	}

	// --- Dashboard ---

	/** A part of the dashboard; its button leads to the screen that tells more. */
	private panel(parent: HTMLElement, title: string, hint: string, more?: { label: string; run: () => void }): HTMLElement {
		const panel = parent.createDiv({ cls: "fm-panel" });
		const head = panel.createDiv({ cls: "fm-panel-head" });
		head.createEl("h3", { text: title });
		if (hint) head.createSpan({ cls: "fm-muted", text: hint });
		if (more) {
			const button = head.createEl("button", { cls: "fm-more", attr: { type: "button", "aria-label": `${title}: ${more.label}` } });
			button.createSpan({ text: more.label });
			setIcon(button.createSpan({ cls: "fm-step-go", attr: { "aria-hidden": "true" } }), "chevron-right");
			button.addEventListener("click", more.run);
		}
		return panel;
	}

	/** How the year goes, where its money goes, what you own and what is coming. */
	private dashboard(el: HTMLElement, year: string, month: string): void {
		const grid = el.createDiv({ cls: "fm-dashboard" });
		const data = yearFlow(this.budgets, year, this.rules);
		const known = data.months.flatMap((m) => (m.flow ? [m.flow] : []));
		const spending = spendingOf(known);
		if (spending.length) {
			this.monthByMonth(grid, data, spending.map((s) => s.category));
			this.whereItGoes(grid, year, spending, data.counted);
		}
		if (this.budgets.length) this.comingUp(grid, aheadOf(this.budgets, month, 6, this.rules));
		this.netWorth(grid);
		this.savings(grid, year);
		if (!grid.childElementCount) grid.remove();
	}

	private monthByMonth(grid: HTMLElement, data: YearFlow, order: string[]): void {
		const panel = this.panel(grid, "In and out", "The line is income", { label: "Trends", run: () => this.openTab("budget", "dashboard") });
		const bars = data.months.map(({ month, flow }) => {
			const parts = flow ? spendingOf([flow]).sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category)) : [];
			return {
				tick: shortMonth(month, false, this.plugin.locale),
				marker: flow?.income ?? 0,
				// Nearly the whole year is a forecast: paler bars would only dull it.
				light: false,
				segments: parts.map((p) => ({ label: p.category, cents: p.cents, colour: categoryColour(p.category, this.rules) })),
				run: () => this.openMonth(month, "liquidity"),
				tip: (tip: HTMLElement) => {
					tip.createDiv({ cls: "fm-tip-title", text: atLabel(month, this.plugin.locale) });
					if (!flow) return void tip.createDiv({ cls: "fm-muted", text: "No snapshot" });
					tipRow(tip, "Income", this.money(flow.income), "fm-c-income is-line");
					for (const p of [...parts].reverse()) tipRow(tip, p.category || "No category", this.money(p.cents), categoryColour(p.category, this.rules));
					tipRow(tip, "Left after everything", this.money(flow.free));
				},
			};
		});
		stackedBars(panel, bars, (cents) => this.money(cents, true), `What comes in and goes out per month of ${data.year}`, true);
	}

	private whereItGoes(grid: HTMLElement, year: string, spending: { category: string; cents: number }[], counted: number): void {
		const total = spending.reduce((t, s) => t + s.cents, 0);
		const panel = this.panel(grid, "Where the money goes", `${this.money(total, true)} in ${counted < 12 ? `${this.count(counted, "month")} of ${year}` : year}`);
		const list = panel.createEl("ul", { cls: "fm-shares" });
		const row = (label: string, cents: number, colour: string) => {
			const item = list.createEl("li", { cls: "fm-share" });
			item.createSpan({ text: label });
			item.createSpan({ cls: "fm-num", text: this.money(cents, true) });
			item.createSpan({ cls: ["fm-share-bar", colour], attr: { "aria-hidden": "true" } }).setCssProps({ "--fm-share": `${(Math.max(0, cents) / Math.max(1, spending[0].cents)) * 100}%` });
		};
		// A last single one needs no heap of its own.
		const most = spending.length > 8 ? 7 : 8;
		for (const s of spending.slice(0, most)) row(s.category || "No category", s.cents, categoryColour(s.category, this.rules));
		const rest = spending.slice(most);
		if (rest.length) row(`${rest.length} others`, rest.reduce((t, s) => t + s.cents, 0), "fm-c-other");
	}

	private comingUp(grid: HTMLElement, ahead: Ahead[]): void {
		const panel = this.panel(grid, "Coming up", "What is different in the next six months");
		if (!ahead.length) return this.nothing(panel, "Nothing out of the ordinary.");
		const list = panel.createDiv({ cls: "fm-ahead" });
		const WHAT: Record<Ahead["what"], string> = { short: "short after fixed costs", once: "one-off", yearly: "", stops: "stops, per month" };
		const most = ahead.length > 8 ? 7 : 8;
		for (const { month, what, line, cents } of ahead.slice(0, most)) {
			const row = list.createEl("button", { cls: "fm-ahead-row", attr: { type: "button" } });
			row.createSpan({ cls: "fm-muted", text: shortMonth(month, false, this.plugin.locale) });
			const words = row.createSpan({ cls: "fm-ahead-words" });
			words.createSpan({ text: line ? lineTitle(line) : this.monthName(month) });
			const sub = line && what === "yearly" ? rhythm(line, this.plugin.locale).split(" · ")[0].toLowerCase() : WHAT[what];
			words.createSpan({ cls: "fm-muted", text: ` ${sub}` });
			row.createSpan({ cls: ["fm-num", what === "short" ? "fm-negative" : ""], text: what === "short" ? this.money(cents) : this.plugin.delta(cents) });
			row.addEventListener("click", () => this.openMonth(month, "liquidity"));
		}
		if (ahead.length > most) this.nothing(panel, `And ${ahead.length - most} more.`);
	}

	/** Net worth from the snapshots; from the estimate per month when there are too few. */
	private netWorth(grid: HTMLElement): void {
		const dated = this.balances.map((s) => ({ date: s.at, net: balanceTotals(s.lines).net, light: s.status === "projection", name: s.name }));
		const points = dated.length > 1 ? dated : netWorthEstimate(this.plugin.snapshots("balance"), this.plugin.series()).map((m) => ({ date: m.date, net: m.net, light: false, name: "Estimate" }));
		if (points.length < 2) return;
		const first = points[0];
		// A projection is no change yet.
		const last = points.filter((p) => p.date <= this.today && !p.light).pop();
		const panel = this.panel(grid, "Net worth", last && last !== first ? `${this.plugin.delta(last.net - first.net)} since ${atLabel(first.date, this.plugin.locale)}` : "", { label: "Assets and debts", run: () => this.openTab("balance", "dashboard") });
		const long = points.length > 18;
		const list: LinePoint[] = points.map((p, i) => ({
			x: Date.parse(`${p.date}T00:00:00Z`) / 86400000,
			tick: !long ? shortMonth(p.date.slice(0, 7), true, this.plugin.locale) : i === 0 || points[i - 1].date.slice(0, 4) !== p.date.slice(0, 4) ? p.date.slice(0, 4) : "",
			values: [p.net],
			light: p.light,
			// The estimate leaves out a month it knows too little about.
			gap: dated.length < 2 && i > 0 && Date.parse(p.date) - Date.parse(points[i - 1].date) > 31 * 86400000,
			tip: (tip) => {
				tip.createDiv({ cls: "fm-tip-title", text: atLabel(p.date, this.plugin.locale) });
				tip.createDiv({ cls: "fm-muted", text: `${p.name}${p.light ? " · projection" : ""}` });
				tipRow(tip, "Net worth", this.money(p.net), "fm-c0");
			},
		}));
		lineChart(panel, list, [{ label: "", colour: "fm-c0" }], (cents) => this.money(cents, true), "Net worth over time");
	}

	/** What the savings should hold by the forecast next to what they really hold, per month of the year on screen. */
	private savings(grid: HTMLElement, year: string): void {
		const rows = savingsYear(year, this.plugin.bankMonths(), this.budgets, this.plugin.snapshots("balance"), this.plugin.series(), this.rules).filter((r) => r.expected !== null || r.actual !== null);
		if (!rows.length) return;
		const panel = this.panel(grid, "Savings, expected and real", "What you start with plus what the forecast adds", { label: "Assets and debts", run: () => this.openTab("balance", "dashboard") });
		panel.addClass("fm-savings");
		const table = panel.createDiv({ cls: "fm-table-wrap" }).createEl("table", { cls: "fm-table fm-adds-up" });
		const head = table.createEl("thead").createEl("tr");
		head.createEl("th", { text: "Month", attr: { scope: "col" } });
		for (const text of ["Start", "Added", "Expected", "Real", "Difference"]) head.createEl("th", { cls: ["fm-num", text === "Start" || text === "Added" ? "fm-wide" : ""], text, attr: { scope: "col" } });
		const tbody = table.createEl("tbody");
		for (const row of rows) {
			const tr = tbody.createEl("tr");
			const open = tr.createEl("th", { attr: { scope: "row" } }).createEl("button", { cls: "fm-link", text: this.monthName(row.month), attr: { type: "button", "aria-label": `Open ${atLabel(row.month, this.plugin.locale)}` } });
			open.addEventListener("click", () => this.openMonth(row.month, "liquidity"));
			const whole = (cents: number | null) => (cents === null ? "–" : this.money(cents, true));
			const start = tr.createEl("td", { cls: ["fm-num fm-wide", row.noted ? "" : "fm-muted"], text: whole(row.start) });
			if (!row.noted && row.start !== null) start.createSpan({ cls: "fm-hidden", text: " expected" });
			tr.createEl("td", { cls: "fm-num fm-wide", text: row.added === null ? "–" : this.plugin.delta(row.added, true) || whole(0) });
			tr.createEl("td", { cls: ["fm-num", row.actual === null ? "" : "fm-muted"], text: whole(row.expected) });
			tr.createEl("td", { cls: "fm-num", text: whole(row.actual) });
			tr.createEl("td", { cls: ["fm-num", (row.difference ?? 0) <= -50 ? "fm-negative" : ""], text: row.difference === null ? "–" : this.plugin.delta(row.difference, true) || whole(0) });
		}
	}

	// --- Year ---

	private year(el: HTMLElement, lens: "liquidity" | "costs", year: string): void {
		const data = yearFlow(this.budgets, year, this.rules);
		const years = yearsOf(this.budgets, this.today);
		const at = years.indexOf(year);
		const partly = data.counted < 12 ? ` · ${data.counted} of 12 months have a snapshot` : "";
		const tools = this.head(el, `${LENS_INFO[lens].label} ${year}`, `${lens === "costs" ? "What living costs: no savings or repayment, but the wear of your things" : "What comes in and goes out by the forecast"}${partly}`);
		const step = (index: number) => (at !== -1 && years[index] ? { year: years[index] } : null);
		this.tools(tools, lens, step(at - 1), step(at + 1), "year");
		if (!data.counted) return this.nothing(el, "No budget snapshot counts in this year.");
		const known = data.months.flatMap((m) => (m.flow ? [m.flow] : []));
		const sum = el.createDiv({ cls: ["fm-sum", lens === "liquidity" && known.some(hasMore) ? "is-four" : ""] });
		const tile = (label: string, cents: number, main = false) => {
			const item = sum.createDiv({ cls: ["fm-sum-item", main ? "is-main" : ""] });
			item.createDiv({ cls: "fm-sum-label", text: label });
			item.createDiv({ cls: ["fm-sum-value", cents < 0 ? "fm-negative" : ""], text: this.money(cents, true) });
		};
		if (lens === "liquidity") {
			tile("Comes in", data.sum.income);
			tile("Goes out", data.sum.out);
			if (known.some(hasMore)) tile("Left over", data.sum.free, true);
			tile("Left after fixed costs", data.sum.afterFixed, !known.some(hasMore));
			const short = known.filter((f) => f.afterFixed < 0);
			const names = (flows: MonthFlow[]) => flows.map((f) => this.monthName(f.month)).join(", ");
			const below = known.filter((f) => f.afterFixed >= 0 && f.free < 0);
			if (short.length || below.length) {
				const warning = el.createDiv({ cls: "fm-short-note" });
				setIcon(warning.createSpan({ cls: "fm-check-icon" }), "triangle-alert");
				warning.createSpan({ text: [short.length ? `Short after fixed costs in ${names(short)}.` : "", below.length ? `Short after everything in ${names(below)}.` : ""].filter(Boolean).join(" ") });
			}
		} else {
			tile("Real costs", data.sum.costs, true);
			tile("Per month", Math.round(data.sum.costs / data.counted));
			if (data.sum.costReserve) tile("Of which upkeep and depreciation", data.sum.costReserve);
		}
		const grid = el.createDiv({ cls: "fm-blocks is-months" });
		for (const { month, flow } of data.months) {
			const now = month === this.today.slice(0, 7);
			if (!flow) {
				const empty = grid.createDiv({ cls: "fm-block is-empty" });
				empty.createSpan({ cls: "fm-block-label", text: this.monthName(month) });
				empty.createSpan({ cls: "fm-block-sub", text: "No snapshot" });
				continue;
			}
			const value = lens === "liquidity" ? flow.afterFixed : flow.costs;
			const short = lens === "liquidity" && value < 0;
			const block = this.block(grid, {
				label: this.monthName(month),
				value: this.money(value, true),
				short,
				cls: [now ? "is-now" : "", flow.snapshot.status === "projection" ? "is-projection" : ""].join(" ").trim(),
				sub: lens === "liquidity" ? [short ? "short after fixed costs" : "after fixed costs", ...(!hasMore(flow) || flow.free < 0 ? [] : [`${this.money(flow.free, true)} after everything`])] : flow.costReserve ? [`${this.money(flow.costReserve, true)} upkeep and depreciation`] : [],
				run: () => this.to({ year, month }),
			});
			if (lens === "liquidity" && hasMore(flow) && flow.free < 0) block.createSpan({ cls: "fm-block-sub fm-negative", text: `${this.money(flow.free, true)} after everything` });
			if (now) block.querySelector(".fm-block-head")?.createSpan({ cls: "fm-tag", text: "Now" });
		}
		if (lens === "liquidity") this.cashYear(el, data);
	}

	/** The year as a cash book: every month with what comes in, goes out and is left, and the total below. */
	private cashYear(el: HTMLElement, data: YearFlow): void {
		const table = el.createDiv({ cls: "fm-table-wrap fm-cash-year" }).createEl("table", { cls: "fm-table" });
		const head = table.createEl("thead").createEl("tr");
		for (const text of ["Month", "Comes in", "Goes out", "Left over"]) head.createEl("th", { cls: text === "Month" ? "" : "fm-num", text, attr: { scope: "col" } });
		const tbody = table.createEl("tbody");
		const row = (label: string, flow: Flow, cls: string) => {
			const tr = tbody.createEl("tr", { cls });
			tr.createEl("th", { text: label, attr: { scope: "row" } });
			for (const cents of [flow.income, flow.out, flow.free]) tr.createEl("td", { cls: ["fm-num", cents < 0 ? "fm-negative" : ""], text: this.money(cents) });
		};
		for (const { month, flow } of data.months) if (flow) row(this.monthName(month), flow, "");
		row(`Total ${data.year}`, data.sum, "fm-row-total");
	}

	// --- Month ---

	private month(el: HTMLElement, lens: "liquidity" | "costs", month: string): void {
		const flow = monthFlow(this.budgets, month, this.rules);
		const title = atLabel(month, this.plugin.locale);
		const step = this.nav.step as Step | null;
		if (!flow) {
			this.head(el, title);
			return this.nothing(el, "No budget snapshot counts in this month.");
		}
		if (step) return this.group(el, lens, flow, step);
		const from = flow.snapshot;
		const same = from.at === month;
		const tools = this.head(el, title, `${same ? "" : "Carried on from "}${from.name}${from.status === "projection" ? " · forecast" : ""}`);
		const other = (by: number) => {
			const to = shiftMonth(month, by);
			return monthFlow(this.budgets, to, this.rules) && yearsOf(this.budgets, this.today).includes(to.slice(0, 4)) ? { year: to.slice(0, 4), month: to } : null;
		};
		this.tools(tools, lens, other(-1), other(1), "month");
		chip(tools, "Forecast and actual", "calendar", () => this.openMonth(month, lens));
		if (from.problems.length) {
			const problems = el.createDiv({ cls: "fm-problems" });
			for (const problem of from.problems) problems.createDiv({ text: problem });
		}
		const list = el.createDiv({ cls: "fm-steps" });
		if (lens === "liquidity") {
			this.stepRow(list, "income", flow.income, "", flow.oneOff ? `of which ${this.money(flow.oneOff)} one-off` : "");
			this.stepRow(list, "fixed", flow.fixed, "−");
			this.totalRow(list, "Left after fixed costs", flow.afterFixed, true);
			// Only what the month has: without living and savings it ends after the fixed costs.
			const has = (step: Step) => flow.effects.some((e) => e.step === step && !e.elsewhere);
			if (has("living")) this.stepRow(list, "living", flow.living, "−", "your target for the month");
			if (has("living") && (has("later") || has("saving"))) this.totalRow(list, "Left after living", flow.afterLiving);
			if (has("later")) this.stepRow(list, "later", flow.later, "−");
			if (has("saving")) this.stepRow(list, "saving", flow.saving, "−");
			if (has("living") || has("later") || has("saving")) this.totalRow(list, "Left over", flow.free);
			this.bridge(el, "In and out", [
				["Comes in", flow.income],
				["Goes out", -flow.out],
			], ["Left over", flow.free]);
			this.bridge(el, "What it does to your net worth", [
				["Repayment of mortgage and loans", flow.repayment],
				["Savings and investing", flow.saving],
				["Left on the bank", flow.free],
			], ["Added to your net worth", flow.toWealth], flow.costReserve ? `Upkeep and depreciation of ${this.money(flow.costReserve)} were not paid this month; they count in Real costs.` : "");
		} else {
			this.stepRow(list, "fixed", flow.costFixed, "", flow.repayment ? "without repayment" : "");
			this.stepRow(list, "living", flow.costLiving, "+");
			this.stepRow(list, "later", flow.costLater, "+");
			this.stepRow(list, "reserve", flow.costReserve, "+", "set aside, not paid");
			this.totalRow(list, "Real costs", flow.costs, true);
			this.bridge(el, "From costs to the bank", this.costBridge(flow), ["Leaves the bank", flow.income - flow.free]);
		}
		this.gaps(el, flow);
	}

	private costBridge(flow: Flow): [string, number][] {
		const used = flow.costReserve - flow.reserve + flow.spread;
		const rows: [string, number][] = [["Real costs", flow.costs]];
		if (flow.costReserve) rows.push(["Upkeep and depreciation, not paid", -flow.costReserve]);
		if (used) rows.push(["Paid for upkeep and purchases", used]);
		if (flow.spread) rows.push(["Paid in another month than it is for", -flow.spread]);
		rows.push(["Repayment of mortgage and loans", flow.repayment], ["Savings and investing", flow.saving]);
		return rows;
	}

	private stepRow(list: HTMLElement, step: Step, cents: number, sign: string, sub = ""): void {
		const row = list.createEl("button", { cls: ["fm-step", `is-${step}`], attr: { type: "button" } });
		setIcon(row.createSpan({ cls: "fm-step-icon" }), STEP_INFO[step].icon);
		const words = row.createSpan({ cls: "fm-step-words" });
		words.createSpan({ cls: "fm-step-label", text: STEP_INFO[step].label });
		if (sub) words.createSpan({ cls: "fm-block-sub", text: sub });
		// Money that goes the other way, such as taken from savings, turns the sign around.
		const shown = sign && cents < 0 ? (sign === "+" ? "−" : "+") : sign;
		row.createSpan({ cls: "fm-step-value", text: shown ? `${shown} ${this.money(Math.abs(cents))}` : this.money(cents) });
		setIcon(row.createSpan({ cls: "fm-step-go", attr: { "aria-hidden": "true" } }), "chevron-right");
		row.addEventListener("click", () => this.to({ step }));
	}

	private totalRow(list: HTMLElement, label: string, cents: number, main = false): void {
		const row = list.createDiv({ cls: ["fm-step-total", main ? "is-main" : "", cents < 0 ? "is-short" : ""] });
		row.createSpan({ cls: "fm-step-label", text: label });
		if (cents < 0) row.createSpan({ cls: "fm-tag is-short", text: "Short" });
		row.createSpan({ cls: "fm-step-value", text: this.money(cents) });
	}

	/** A small sum that ties one perspective to another. */
	private bridge(el: HTMLElement, title: string, rows: [string, number][], total: [string, number], note = ""): void {
		const box = el.createDiv({ cls: "fm-bridge" });
		box.createEl("h3", { text: title });
		for (const [index, [label, cents]] of [...rows, total].entries()) {
			const row = box.createDiv({ cls: ["fm-bridge-row", index === rows.length ? "is-total" : ""] });
			row.createSpan({ text: label });
			row.createSpan({ cls: "fm-num", text: this.money(cents) });
		}
		if (note) box.createDiv({ cls: "fm-muted", text: note });
	}

	/** What is still missing on the lines of the month, in one sentence each. */
	private gaps(el: HTMLElement, flow: MonthFlow): void {
		const gaps = labelGaps(flow.effects.filter((e) => !e.elsewhere).map((e) => e.line), this.rules, this.today);
		const items = [
			[gaps.leeway, "without leeway label"],
			[gaps.source, "without source"],
			[gaps.unchecked, "never checked"],
			[gaps.stale, `checked more than ${CHECK_MONTHS} months ago`],
			[gaps.split, "not split into interest and repayment"],
		].filter(([n]) => n) as [number, string][];
		const box = el.createDiv({ cls: "fm-gaps" });
		box.createSpan({ text: items.length ? `Of ${gaps.lines} lines:` : `All ${gaps.lines} lines are labelled and up to date.` });
		for (const [n, label] of items) box.createSpan({ cls: "fm-tag is-missing", text: `${n} ${label}` });
	}

	// --- Down to one line ---

	private group(el: HTMLElement, lens: "liquidity" | "costs", flow: MonthFlow, step: Step): void {
		const amount = (e: Effect) => (lens === "costs" ? e.cost : e.cash);
		// Under costs a payment from what was set aside, or a pure repayment, is no cost and has no place.
		const effects = flow.effects.filter((e) => e.step === step && (lens === "liquidity" ? !e.elsewhere : e.cost !== 0 || e.line.cents === 0));
		const byLine = new Map(effects.map((e) => [e.line, e]));
		const groups = byCategory(effects.map((e) => e.line), categoryOrder(effects.map((e) => e.line.category), this.rules)).map((g) => ({ ...g, cents: g.lines.reduce((t, l) => t + amount(byLine.get(l) as Effect), 0) }));
		const { category, line: key } = this.nav;
		const month = atLabel(flow.month, this.plugin.locale);
		if (category === null) {
			this.head(el, STEP_INFO[step].label, `${this.money(groups.reduce((t, g) => t + g.cents, 0))} · ${month}`);
			if (!groups.length) return this.nothing(el, `Nothing here in ${month}.`);
			const grid = el.createDiv({ cls: "fm-blocks" });
			for (const g of groups) this.block(grid, { label: g.category || "No category", value: this.money(g.cents), sub: [this.count(g.lines.length, "line")], run: () => this.to({ category: g.category }) });
			return;
		}
		const group = groups.find((g) => g.category.toLowerCase() === category.toLowerCase());
		const found = key === null ? undefined : group?.lines.find((l) => l.key === key);
		if (key !== null) {
			this.head(el, found ? lineTitle(found) : "No longer here", month);
			if (!found) return this.nothing(el, flow.snapshot.lines.some((l) => l.key === key && hasStopped(l, flow.month)) ? "This line has stopped and no longer counts in this month." : flow.snapshot.lines.some((l) => l.key === key && !takesPart(l, flow.month)) ? "This line takes no part in this month." : flow.snapshot.lines.some((l) => l.key === key) ? `This one-off line counts only in ${atLabel(flow.snapshot.at, this.plugin.locale)}.` : "This line is no longer in the snapshot.");
			// The line as the note has it: in a month it holds only what it pays then.
			const effect = byLine.get(found) ?? null;
			const from = effect?.elsewhere?.snapshot ?? flow.snapshot;
			return this.detail(el, from, from.lines.find((l) => l.key === key) ?? found, effect);
		}
		this.head(el, category || "No category", `${this.money(group?.cents ?? 0)} · ${month}`);
		if (!group) return this.nothing(el, `Nothing here in ${month}.`);
		const homes = homesOf(this.budgets.flatMap((s) => s.lines));
		const units = byUnit(group.lines, homes);
		for (const part of units) {
			// One sum per home, as soon as a line says which home it belongs to.
			if (units.length > 1 || part.unit) {
				const title = el.createEl("h3", { cls: "fm-over-sub" });
				title.createSpan({ text: part.unit || "Not assigned" });
				title.createSpan({ cls: "fm-over-sum", text: this.money(part.lines.reduce((t, l) => t + amount(byLine.get(l) as Effect), 0)) });
			}
			const list = el.createDiv({ cls: "fm-rows" });
			for (const line of inOrder(part.lines, homes)) this.lineRow(list, line, amount(byLine.get(line) as Effect), true);
		}
	}

	private count(n: number, word: string): string {
		return `${n} ${word}${n === 1 ? "" : "s"}`;
	}

	private lineRow(list: HTMLElement, line: Line, cents: number, budget: boolean): void {
		const row = list.createEl("button", { cls: "fm-row", attr: { type: "button" } });
		const words = row.createSpan({ cls: "fm-row-words" });
		words.createSpan({ cls: "fm-row-label", text: budget ? lineTitle(line) : line.label });
		const facts = budget ? [line.sort, line.leeway && LEEWAY_LABEL[line.leeway], line.once || line.every ? rhythm(line, this.plugin.locale) : ""].filter(Boolean) : [];
		if (facts.length) words.createSpan({ cls: "fm-muted", text: facts.join(" · ") });
		// What asks for something is one label; the line itself says it in full.
		const state = checkState(line, this.today);
		const todo = [budget && needsLeeway(line, this.rules) ? "no leeway label" : "", budget && needsSplit(line, this.rules) ? "not split" : "", line.origin ? "" : "no source", state === "unchecked" ? "never checked" : ""].filter(Boolean).join(", ");
		if (state === "stale" || todo) {
			const text = [state === "stale" ? "check again" : "", todo].filter(Boolean).join(", ");
			words.createSpan({ cls: "fm-tags" }).createSpan({ cls: ["fm-tag", state === "stale" ? "is-stale" : "is-missing"], text: text.charAt(0).toUpperCase() + text.slice(1) });
		}
		row.createSpan({ cls: "fm-step-value", text: this.money(cents) });
		setIcon(row.createSpan({ cls: "fm-step-go", attr: { "aria-hidden": "true" } }), "chevron-right");
		row.addEventListener("click", () => this.to({ line: line.key }));
	}

	/** Everything known about one line, and what is still missing. */
	private detail(el: HTMLElement, snapshot: Snapshot, line: Line, effect: Effect | null): void {
		const card = el.createDiv({ cls: "fm-detail" });
		card.createDiv({ cls: "fm-detail-value", text: this.money(line.cents) });
		const state = checkState(line, this.today);
		const fresh = card.createDiv({ cls: ["fm-fresh", `is-${state}`] });
		setIcon(fresh.createSpan({ cls: "fm-check-icon" }), state === "current" ? "circle-check" : state === "stale" ? "clock-alert" : "circle-help");
		fresh.createSpan({ text: state === "current" ? "Up to date" : state === "stale" ? `Checked more than ${CHECK_MONTHS} months ago: check again` : "Never checked" });
		const facts = card.createEl("dl", { cls: "fm-facts" });
		const fact = (label: string, value: string, missing = "Not filled in"): HTMLElement => {
			facts.createEl("dt", { text: label });
			return facts.createEl("dd", { cls: value ? "" : "is-missing", text: value || missing });
		};
		const source = fact("Source", line.origin ?? "");
		if (line.origin) {
			source.empty();
			this.sourceText(source, line.origin, snapshot.path);
		}
		fact("Last checked", line.checked ? atLabel(line.checked, this.plugin.locale) : "", "Never");
		if (effect) {
			fact("Category", line.category);
			if (line.unit) fact("Belongs to", line.unit);
			if (line.provider) fact("Provider", line.provider);
			if (line.owner) fact("Owner", line.owner);
			if (line.account) fact("Account", line.account);
			fact("Type", line.sort ?? "");
			if (line.leeway || needsLeeway(line, this.rules)) fact("Leeway", line.leeway ? LEEWAY_LABEL[line.leeway] : "", "No label");
			// On plain savings an interest column is the note's own, such as a rate, and counts for nothing.
			const ownColumn = effect.step === "saving" && !isLoan(line) && line.leeway !== "wealth";
			if (isSplit(line) && !ownColumn && !splitFits(line)) fact("Interest and repayment", "", "Does not fit in the amount and is ignored");
			else if (isSplit(line) && !ownColumn) {
				const repaid = repaymentOf(line);
				fact("Interest", line.interest === null || line.interest === undefined ? this.money(line.cents - repaid) : this.money(line.interest));
				fact("Repayment", `${this.money(repaid)} · lowers your debt, no cost`);
			} else if (needsSplit(line, this.rules)) fact("Interest and repayment", "", "Not split: the whole amount counts as a cost");
			fact("Counts in", this.countsIn(line, effect));
			fact("Repeats", line.once ? `One-off, only in ${atLabel(snapshot.at, this.plugin.locale)}` : line.stopped ? `${rhythm(line, this.plugin.locale)}, stopped from ${atLabel(line.stopped, this.plugin.locale)}` : rhythm(line, this.plugin.locale));
			if (line.every && !line.once) fact("Per month", this.money(perMonth(line)));
			if (line.covers) fact("Paid for", coversLabel(line.covers, this.plugin.locale));
			if (line.skipped) fact("Not in", line.skipped.split(", ").map((m) => atLabel(m, this.plugin.locale)).join(", "));
		} else {
			fact("Group", line.category);
			fact("Owner", line.owner);
		}
		if (line.note) fact("Note", line.note);
		fact("Snapshot", `${snapshot.name} · ${atLabel(snapshot.at, this.plugin.locale)}`);
		const actions = card.createDiv({ cls: "fm-actions" });
		const action = (label: string, icon: string, run: () => void) => {
			const button = actions.createEl("button", { cls: "fm-chip", attr: { type: "button" } });
			setIcon(button.createSpan(), icon);
			button.createSpan({ text: label });
			button.addEventListener("click", run);
		};
		if (effect) action("History", "history", () => new HistoryModal(this.app, this.plugin, snapshot, line, true, this.nav.month ?? "").open());
		action("Edit", "pencil", () => new LineModal(this.app, this.plugin, snapshot, line, {}, effect?.elsewhere?.paidIn ?? this.nav.month ?? "").open());
		if (line.checked !== this.today) action("Checked today", "check", () => void this.plugin.editLines(snapshot.path, (lines) => lines.map((l) => (l.key === line.key ? { ...l, checked: this.today } : l)), `${line.label}: checked today`));
		action("Open note", "file-text", () => void this.plugin.openNote(snapshot.path));
	}

	private countsIn(line: Line, effect: Effect): string {
		switch (effect.step) {
			case "income":
				return "In and out";
			case "saving":
				return "In and out, and net worth; no cost";
			case "reserve":
				return "Real costs; in and out once it is paid";
			default:
				if (wearOf(line) && effect.cost === 0) return "In and out; the cost is in the amount set aside";
				return effect.wealth ? "In and out; the interest in real costs, the repayment in net worth" : "In and out, and real costs";
		}
	}

	private sourceText(el: HTMLElement, text: string, path: string): void {
		for (const part of sourceParts(text)) {
			if (part.url) el.createEl("a", { cls: "external-link", text: part.text, href: part.url });
			else if (part.note) {
				const note = part.note;
				const link = el.createEl("a", { cls: "internal-link", text: part.text, href: "#" });
				link.addEventListener("click", (event) => {
					event.preventDefault();
					void this.app.workspace.openLinkText(note, path, "tab");
				});
			} else el.appendText(part.text);
		}
	}

	// --- Wealth ---

	private wealth(el: HTMLElement): void {
		const { step, category, line: key } = this.nav;
		if (!this.balances.length) {
			this.head(el, "Net worth");
			return this.nothing(el, "No assets and debts snapshot yet.");
		}
		const now = currentOf(this.balances, this.today);
		const date = atLabel(now.at, this.plugin.locale);
		const when = `${now.name.toLowerCase() === date.toLowerCase() ? "" : `${now.name} · `}${date}`;
		if (step !== null && category !== null) {
			const type = step as PositionType;
			const lines = now.lines.filter((l) => l.type === type && l.category.toLowerCase() === category.toLowerCase());
			if (key !== null) {
				const found = lines.find((l) => l.key === key);
				this.head(el, found?.label ?? "No longer here", when);
				if (!found) return this.nothing(el, "This position is no longer in the snapshot.");
				return this.detail(el, now, found, null);
			}
			this.head(el, category || "No group", `${TYPE_INFO[type].label} · ${when}`);
			if (!lines.length) return this.nothing(el, "Nothing here any more.");
			const list = el.createDiv({ cls: "fm-rows" });
			for (const line of [...lines].sort((a, b) => b.cents - a.cents)) this.lineRow(list, line, line.cents, false);
			return;
		}
		const tools = this.head(el, LENS_INFO.wealth.label, `What you own minus what you owe · ${when}`);
		chip(tools, "Over time", "chart-line", () => this.openTab("balance", "dashboard"));
		const totals = balanceTotals(now.lines);
		const sum = el.createDiv({ cls: "fm-sum" });
		for (const [label, cents, main] of [["Assets", totals.assets, false], ["Debts", totals.debts, false], ["Net worth", totals.net, true]] as [string, number, boolean][]) {
			const item = sum.createDiv({ cls: ["fm-sum-item", main ? "is-main" : ""] });
			item.createDiv({ cls: "fm-sum-label", text: label });
			item.createDiv({ cls: ["fm-sum-value", cents < 0 ? "fm-negative" : ""], text: this.money(cents, true) });
		}
		for (const type of ["asset", "debt"] as PositionType[]) {
			const lines = now.lines.filter((l) => l.type === type);
			if (!lines.length) continue;
			const title = el.createEl("h3", { cls: "fm-over-sub" });
			setIcon(title.createSpan({ cls: "fm-block-icon" }), TYPE_INFO[type].icon);
			title.createSpan({ text: TYPE_INFO[type].label });
			const grid = el.createDiv({ cls: "fm-blocks" });
			for (const g of byCategory(lines, categoryOrder(lines.map((l) => l.category), [])))
				this.block(grid, { label: g.category || "No group", value: this.money(g.cents, true), cls: `is-${type}`, sub: [this.count(g.lines.length, "position")], run: () => this.to({ step: type, category: g.category }) });
		}
		const month = this.today.slice(0, 7);
		const flow = monthFlow(this.budgets, month, this.rules);
		if (flow)
			this.bridge(el, `What ${atLabel(month, this.plugin.locale)} adds, by your budget`, [
				["Repayment of mortgage and loans", flow.repayment],
				["Savings and investing", flow.saving],
				["Left on the bank", flow.free],
			], ["Added to your net worth", flow.toWealth]);
	}
}
