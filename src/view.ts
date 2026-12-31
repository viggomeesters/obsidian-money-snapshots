import { ItemView, Menu, Notice, setIcon, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { colourClass, legend, lineChart, stackedBars, tipRow, type Bar, type LinePoint } from "./charts.ts";
import { LineModal, NewSnapshotModal } from "./modals.ts";
import {
	atLabel,
	balanceTotals,
	budgetFor,
	budgetSeries,
	budgetTotals,
	byCategory,
	byUnit,
	categoryOrder,
	compareRows,
	currentOf,
	dateKey,
	diffLines,
	effectiveBudget,
	isMonth,
	KIND_INFO,
	LEEWAY_LABEL,
	hasStopped,
	laterWith,
	linesIn,
	nextMonth,
	shiftMonth,
	parseAmount,
	storeAmount,
	parseKind,
	positionTrends,
	previousOf,
	priorLines,
	netWorthEstimate,
	ESTIMATE_MONTHS,
	timeline,
	roleOf,
	stepOf,
	shortMonth,
	type CompareRow,
	type Kind,
	type Line,
	type PositionTrend,
	type PositionType,
	type Role,
	type Snapshot,
} from "./model.ts";
import { budgetActual, checksPass, type BankMonth, type CategoryRow } from "./bank.ts";
import { yearFlow, yearsOf } from "./flows.ts";
import { HOME, Overview, parseNav, type Nav } from "./overview.ts";
import { bankFolder } from "./config.ts";
import type MoneySnapshots from "./main.ts";

export const FINANCE_VIEW = "money-snapshots-cockpit";

type Screen = "dashboard" | "snapshots";

const SCREEN_INFO: Record<Screen, { label: string; icon: string }> = {
	dashboard: { label: "Dashboard", icon: "chart-column" },
	snapshots: { label: "Snapshots", icon: "list" },
};

const ROLE_LABEL: Record<Role, string> = { income: "Income", expense: "Fixed costs", savings: "Savings", living: "Living budget" };
const TYPE_LABEL: Record<PositionType, string> = { asset: "Assets", debt: "Debts" };

/** How many snapshots stand side by side. */
const COMPARE = 6;

/** What a button is called for a screen reader. */
const nameOf = (button: HTMLElement): string => button.getAttribute("aria-label") ?? button.textContent ?? "";

interface State {
	/** True while the overview is open: liquidity, costs and wealth, down to one line. */
	overview: boolean;
	/** Where in the overview the reader is. */
	nav: Nav;
	kind: Kind;
	screen: Screen;
	selected: Partial<Record<Kind, string>>;
	/** Scenarios and incomplete snapshots put next to the timeline in the side-by-side table, by path. */
	extra: Partial<Record<Kind, string[]>>;
	/** The position whose balances over time are drawn, by key. */
	position: string | null;
	/** True while the bank tab is open; `kind` keeps the last snapshot tab. */
	bank: boolean;
	/** The bank month shown on the bank tab and in budget and actual, by path. */
	bankMonth: string | null;
	/** The month shown on the snapshots screen of the budget, `YYYY-MM`; a snapshot also counts in months after its first. */
	month: string | null;
}

const OVERVIEW_TAB = { label: "Overview", icon: "layout-grid" };
/** The label of the bank tab. */
const BANK_TAB = { label: "Bank", icon: "arrow-left-right" };
const CHECKS: { field: "classified" | "balanced" | "netWorth"; label: string; hint: string }[] = [
	{ field: "classified", label: "Classified", hint: "Every line has a category" },
	{ field: "balanced", label: "Balanced", hint: "The lines add up to the change on the accounts" },
	{ field: "netWorth", label: "Net worth", hint: "The change in net worth agrees with the snapshots" },
];

/** Where a snapshot is listed: in the course of time, among the what-ifs or among the incomplete ones. */
type Shelf = "timeline" | "scenario" | "partial";
const SHELF_LABEL: Record<Shelf, string> = { timeline: "Timeline", scenario: "Scenarios", partial: "Incomplete" };
const shelfOf = (snapshot: Snapshot): Shelf => (snapshot.status === "scenario" ? "scenario" : snapshot.partial ? "partial" : "timeline");

/** Whether more of something is good, bad or neither. */
type Sense = "up" | "down" | null;

/** Draws the cockpit into `root` and redraws it when a snapshot changes. */
export class Cockpit {
	state: State = { overview: true, nav: HOME, kind: "budget", screen: "dashboard", selected: {}, extra: {}, position: null, bank: false, bankMonth: null, month: null };
	/** Rows opened in the side-by-side table. */
	private open = new Set<string>();
	private unsubscribe: (() => void) | null = null;

	constructor(
		private readonly plugin: MoneySnapshots,
		private readonly root: HTMLElement,
		private readonly saveLayout: () => void,
	) {}

	start(): void {
		this.unsubscribe = this.plugin.onChange(() => this.render());
		this.render();
	}

	stop(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
	}

	private set(change: Partial<State>): void {
		Object.assign(this.state, change);
		this.render();
		this.saveLayout();
	}

	private select(snapshot: Snapshot, month: string | null = snapshot.at || null): void {
		this.set({ kind: snapshot.kind, overview: false, bank: false, screen: "snapshots", selected: { ...this.state.selected, [snapshot.kind]: snapshot.path }, ...(snapshot.kind === "budget" ? { month } : {}) });
	}

	/** Another place in the overview: from its top, with the title focused so a keyboard or screen reader follows. */
	private go(nav: Nav): void {
		const stepping = /^(Previous|Next) /.test(this.heldButton() ?? "");
		this.set({ nav });
		this.root.scrollTop = 0;
		// Stepping through months or years keeps the button, which the redraw gave its focus back.
		if (stepping && this.heldButton()) return;
		this.root.querySelector<HTMLElement>(".fm-over-title")?.focus({ preventScroll: true });
	}

	/** The name of the overview button that has the focus. */
	private heldButton(): string | null {
		const active = this.root.querySelector<HTMLElement>(".fm-overview button:focus");
		return active ? nameOf(active) : null;
	}

	/** True while the old screen is removed: a field that loses focus then is not saved. */
	private drawing = false;

	render(): void {
		const root = this.root;
		// An amount being typed survives a redraw: its field, text and cursor come back.
		const active = root.querySelector<HTMLInputElement>("input[data-focus]:focus");
		const typing = active ? { id: active.dataset.focus, value: active.value, start: active.selectionStart, end: active.selectionEnd } : null;
		const held = this.heldButton();
		const onTitle = root.querySelector(".fm-over-title:focus") !== null;
		const scroll = root.scrollTop;
		this.drawing = true;
		root.empty();
		this.drawing = false;
		root.addClass("fm-cockpit");
		this.header(root);
		const body = root.createDiv({ cls: "fm-body" });
		const snapshots = this.plugin.snapshots(this.state.kind);
		if (!this.plugin.ready) body.createDiv({ cls: "fm-empty", text: "Reading your snapshots…" });
		else if (this.state.overview) new Overview(this.plugin.app, this.plugin, this.state.nav, (nav) => this.go(nav), (kind) => this.set({ kind, overview: false, bank: false, screen: "dashboard" })).render(body);
		else if (this.state.bank) this.bankScreen(body, this.plugin.bankMonths());
		// Balance notes alone are enough for the assets and debts dashboard: it shows them per position.
		else if (!snapshots.length && !(this.state.kind === "balance" && this.state.screen === "dashboard" && this.plugin.series().length)) this.empty(body);
		else if (this.state.screen === "snapshots") this.snapshotScreen(body, snapshots);
		else if (this.state.kind === "budget") this.budgetDashboard(body, snapshots);
		else this.balanceDashboard(body, snapshots);
		root.scrollTop = scroll;
		if (held !== null || onTitle) {
			// The same button, or the title when it is gone: a keyboard never starts over at the top of the app.
			const same = [...root.querySelectorAll<HTMLButtonElement>(".fm-overview button")].find((b) => nameOf(b) === held && !b.disabled);
			(same ?? root.querySelector<HTMLElement>(".fm-over-title"))?.focus({ preventScroll: true });
		}
		if (typing) {
			const input = [...root.querySelectorAll<HTMLInputElement>("input[data-focus]")].find((i) => i.dataset.focus === typing.id);
			if (input) {
				input.value = typing.value;
				input.focus();
				input.setSelectionRange(typing.start, typing.end);
			}
		}
	}

	// --- Header ---

	private header(root: HTMLElement): void {
		const header = root.createDiv({ cls: "fm-header" });
		const tabs = header.createDiv({ cls: "fm-tabs", attr: { role: "tablist" } });
		const overview = tabs.createEl("button", { cls: ["fm-tab", this.state.overview ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(this.state.overview), "aria-label": OVERVIEW_TAB.label, type: "button" } });
		setIcon(overview.createSpan({ cls: "fm-tab-icon" }), OVERVIEW_TAB.icon);
		overview.createSpan({ text: OVERVIEW_TAB.label });
		// A click on the open tab goes back to its start.
		overview.addEventListener("click", () => this.set({ overview: true, nav: this.state.overview ? HOME : this.state.nav }));
		for (const kind of ["budget", "balance"] as Kind[]) {
			const info = KIND_INFO[kind];
			const active = !this.state.overview && !this.state.bank && kind === this.state.kind;
			const tab = tabs.createEl("button", { cls: ["fm-tab", active ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(active), "aria-label": info.label, type: "button" } });
			setIcon(tab.createSpan({ cls: "fm-tab-icon" }), info.icon);
			tab.createSpan({ text: info.label });
			tab.createSpan({ cls: "fm-count", text: String(this.plugin.snapshots(kind).length) });
			tab.addEventListener("click", () => this.set({ kind, overview: false, bank: false }));
		}
		const bankOpen = this.state.bank && !this.state.overview;
		const bankTab = tabs.createEl("button", { cls: ["fm-tab", bankOpen ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(bankOpen), "aria-label": BANK_TAB.label, type: "button" } });
		setIcon(bankTab.createSpan({ cls: "fm-tab-icon" }), BANK_TAB.icon);
		bankTab.createSpan({ text: BANK_TAB.label });
		bankTab.createSpan({ cls: "fm-count", text: String(this.plugin.bankMonths().length) });
		bankTab.addEventListener("click", () => this.set({ overview: false, bank: true }));
		// The bank months are written by another tool: no screens and no new snapshot here.
		if (this.state.overview || this.state.bank) return;
		const bar = header.createDiv({ cls: "fm-toolbar" });
		const screens = bar.createDiv({ cls: "fm-screens", attr: { role: "group" } });
		for (const screen of ["dashboard", "snapshots"] as Screen[]) {
			const active = screen === this.state.screen;
			const button = screens.createEl("button", { cls: ["fm-screen", active ? "is-active" : ""], attr: { "aria-pressed": String(active), type: "button" } });
			setIcon(button.createSpan(), SCREEN_INFO[screen].icon);
			button.createSpan({ text: SCREEN_INFO[screen].label });
			button.addEventListener("click", () => this.set({ screen }));
		}
		const add = bar.createEl("button", { cls: "fm-add mod-cta", attr: { type: "button" } });
		setIcon(add.createSpan(), "plus");
		add.createSpan({ text: "New snapshot" });
		add.addEventListener("click", () => this.newSnapshot(this.selected(this.plugin.snapshots(this.state.kind))));
	}

	private newSnapshot(from: Snapshot | null, at?: string): void {
		const kind = this.state.kind;
		new NewSnapshotModal(this.plugin.app, this.plugin, kind, from, false, (path) => this.set({ screen: "snapshots", month: null, selected: { ...this.state.selected, [kind]: path } }), at).open();
	}

	private empty(body: HTMLElement): void {
		const el = body.createDiv({ cls: "fm-empty" });
		const budget = this.state.kind === "budget";
		el.createDiv({ cls: "fm-empty-title", text: budget ? "No budget snapshot yet" : "No assets and debts snapshot yet" });
		el.createDiv({
			text: budget
				? "A snapshot is your monthly budget as it stands from a certain month: income, fixed costs, savings and what is left for living. Make one now and another when something changes."
				: "A snapshot is what you own and owe on one day: savings, investments, your home, a mortgage, a loan. Make one now and another in a few months to see the trend.",
		});
		const button = el.createEl("button", { cls: "mod-cta", text: "Create the first snapshot", attr: { type: "button" } });
		button.addEventListener("click", () => this.newSnapshot(null));
	}

	// --- Shared pieces ---

	private section(parent: HTMLElement, title: string, hint?: string): HTMLElement {
		const section = parent.createDiv({ cls: "fm-section" });
		const head = section.createDiv({ cls: "fm-section-head" });
		head.createEl("h3", { text: title });
		if (hint) head.createSpan({ cls: "fm-muted", text: hint });
		return section;
	}

	private card(parent: HTMLElement, label: string, cents: number, delta: number | null, sense: Sense, sub?: string): void {
		const card = parent.createDiv({ cls: "fm-card" });
		card.createDiv({ cls: "fm-card-label", text: label });
		card.createDiv({ cls: "fm-card-value", text: this.plugin.money(cents) });
		if (delta !== null && delta !== 0) this.deltaEl(card.createDiv({ cls: "fm-card-delta" }), delta, sense);
		else if (delta === 0) card.createDiv({ cls: "fm-card-delta fm-muted", text: "No change" });
		if (sub) card.createDiv({ cls: "fm-card-sub fm-muted", text: sub });
	}

	/** `▲ +€ 150,00`, coloured only where more or less has a meaning. */
	private deltaEl(parent: HTMLElement, delta: number, sense: Sense): HTMLElement {
		const good = sense === null ? null : (delta > 0) === (sense === "up");
		const el = parent.createSpan({ cls: ["fm-delta", good === null ? "" : good ? "is-good" : "is-bad"] });
		el.createSpan({ cls: "fm-delta-arrow", text: delta > 0 ? "▲" : "▼" });
		el.createSpan({ text: this.plugin.delta(delta) });
		return el;
	}

	private badge(parent: HTMLElement, snapshot: Snapshot): void {
		if (snapshot.status === "projection") parent.createSpan({ cls: "fm-badge", text: "Projection" });
		if (snapshot.status === "scenario") parent.createSpan({ cls: "fm-badge", text: "Scenario" });
		if (snapshot.partial) parent.createSpan({ cls: "fm-badge", text: "Incomplete" });
	}

	/** ` · projection`, ` · scenario`, ` · incomplete` behind a time. */
	private marks(snapshot: Snapshot): string {
		return `${snapshot.status === "actual" ? "" : ` · ${snapshot.status}`}${snapshot.partial ? " · incomplete" : ""}`;
	}

	/** Shown where the timeline is empty: there are only scenarios or incomplete snapshots. */
	private noTimeline(body: HTMLElement): void {
		const el = body.createDiv({ cls: "fm-empty" });
		el.createDiv({ cls: "fm-empty-title", text: "Nothing in the timeline yet" });
		el.createDiv({ text: "There are only scenarios or incomplete snapshots so far. Make a complete snapshot of how things are to see totals and a trend." });
	}

	/** `Second child · from February 2027`; only the time when the name says the same. */
	private nameAndTime(snapshot: Snapshot, time: string): string {
		const same = snapshot.name.toLowerCase() === atLabel(snapshot.at, this.plugin.locale).toLowerCase();
		return same ? time.charAt(0).toUpperCase() + time.slice(1) : `${snapshot.name} · ${time}`;
	}

	/** The selected snapshot of the current kind: the chosen one, else the one that counts today, else the latest. */
	private selected(snapshots: Snapshot[]): Snapshot | null {
		if (!snapshots.length) return null;
		const chosen = snapshots.find((s) => s.path === this.state.selected[this.state.kind]);
		if (chosen) return chosen;
		const line = timeline(snapshots);
		return this.current(line.length ? line : snapshots);
	}

	private current(snapshots: Snapshot[]): Snapshot {
		return currentOf(snapshots, dateKey(new Date()));
	}

	/** The colour of a budget category: its place among the expense categories; savings share one colour. */
	private categoryColour(category: string): string {
		if (roleOf(category, this.plugin.settings.categories) === "savings") return "fm-c-savings";
		const rules = this.plugin.settings.categories.filter((r) => r.role === "expense");
		return colourClass(rules.findIndex((r) => r.name.toLowerCase() === category.trim().toLowerCase()));
	}

	// --- Budget dashboard ---

	private budgetDashboard(body: HTMLElement, all: Snapshot[]): void {
		const rules = this.plugin.settings.categories;
		const snapshots = timeline(all);
		if (!snapshots.length) {
			this.noTimeline(body);
			this.compare(body, snapshots, all);
			return;
		}
		const month = dateKey(new Date()).slice(0, 7);
		const now = effectiveBudget(snapshots, month) ?? snapshots[0];
		const before = previousOf(now, snapshots);
		const totals = budgetTotals(linesIn(now, month > now.at ? month : now.at), rules);
		const old = before ? budgetTotals(priorLines(before, now), rules) : null;

		const head = this.section(body, now.at <= month ? "This month" : "Coming up", this.nameAndTime(now, `from ${atLabel(now.at, this.plugin.locale)}`));
		this.badge(head.querySelector(".fm-section-head") ?? head, now);
		const cards = head.createDiv({ cls: "fm-cards" });
		const versus = before ? `Compared with ${before.name}` : undefined;
		this.card(cards, "Income", totals.income, old ? totals.income - old.income : null, "up", versus);
		this.card(cards, "Fixed costs", totals.expenses, old ? totals.expenses - old.expenses : null, "down");
		this.card(cards, "Savings", totals.savings, old ? totals.savings - old.savings : null, "up");
		this.card(cards, "Free for living", totals.free, old ? totals.free - old.free : null, "up", "Income minus fixed costs and savings");
		if (totals.living > 0) this.card(cards, "Left after living budget", totals.left, old ? totals.left - old.left : null, "up", `Living budget ${this.plugin.money(totals.living)}`);

		const series = budgetSeries(snapshots, month);
		if (series.length > 1) {
			const section = this.section(body, "Where the money goes", "Per month; a snapshot counts until the next one starts, for at most a year");
			const spending = (lines: Line[]) => lines.filter((l) => ["fixed", "later", "saving"].includes(stepOf(l, rules)));
			const order = categoryOrder(series.flatMap((p) => spending(p.snapshot?.lines ?? []).map((l) => l.category)), rules);
			const every = series.length > 60 ? 12 : series.length > 36 ? 6 : series.length > 18 ? 3 : series.length > 9 ? 2 : 1;
			const bars: Bar[] = series.map((point, index) => {
				const snapshot = point.snapshot;
				// A gap: one empty place for all the months in which no snapshot counts.
				if (!snapshot)
					return {
						tick: "…",
						marker: 0,
						light: false,
						segments: [],
						tip: (el) => {
							el.createDiv({ cls: "fm-tip-title", text: point.through && point.through !== point.month ? `${atLabel(point.month, this.plugin.locale)} to ${atLabel(point.through, this.plugin.locale)}` : atLabel(point.month, this.plugin.locale) });
							el.createDiv({ cls: "fm-muted", text: "No snapshot counts here: the one before is more than a year old." });
						},
					};
				// The first month after a gap always says which month and year it is.
				const afterGap = index > 0 && !series[index - 1].snapshot;
				const counted = linesIn(snapshot, point.month);
				const t = budgetTotals(counted, rules);
				const groups = byCategory(spending(counted), order);
				return {
					tick: afterGap || index % every === 0 ? shortMonth(point.month, afterGap || index === 0 || every >= 6 || point.month.endsWith("-01"), this.plugin.locale) : "",
					marker: t.income,
					light: snapshot.status === "projection",
					segments: groups.map((g) => ({ label: g.category, cents: g.cents, colour: this.categoryColour(g.category) })),
					tip: (el) => {
						el.createDiv({ cls: "fm-tip-title", text: atLabel(point.month, this.plugin.locale) });
						el.createDiv({ cls: "fm-muted", text: `${snapshot.name}${snapshot.status === "projection" ? " · projection" : ""}` });
						tipRow(el, "Income", this.plugin.money(t.income), "fm-c-income is-line");
						for (const g of [...groups].reverse()) tipRow(el, g.category, this.plugin.money(g.cents), this.categoryColour(g.category));
						tipRow(el, "Free for living", this.plugin.money(t.free));
					},
				};
			});
			stackedBars(section, bars, (cents) => this.plugin.money(cents, true), "Fixed costs and savings per month by category, with the income as a line");
			legend(section, [
				...order.map((c) => ({ label: c, colour: this.categoryColour(c) })),
				{ label: "Income", colour: "fm-c-income", shape: "line" as const },
				...(series.some((p) => p.snapshot?.status === "projection") ? [{ label: "Projection", colour: "fm-c-other", shape: "light" as const }] : []),
			]);
		}
		this.budgetActual(body, all);
		this.compare(body, snapshots, all);
		this.changes(body, snapshots);
	}

	// --- Bank months ---

	/** The bank month shown: the chosen one, else the latest. */
	private bankMonth(months: BankMonth[]): BankMonth | null {
		return months.find((m) => m.path === this.state.bankMonth) ?? months[months.length - 1] ?? null;
	}

	private monthLabel(month: BankMonth): string {
		return month.period ? atLabel(month.period, this.plugin.locale) : month.name;
	}

	/** A pick list of bank months, newest first; the chosen one shows everywhere. */
	private monthSelect(parent: HTMLElement, months: BankMonth[], chosen: BankMonth): void {
		const select = parent.createEl("select", { cls: "dropdown", attr: { "aria-label": "Bank month" } });
		for (const month of [...months].reverse()) {
			const option = select.createEl("option", { value: month.path, text: `${this.monthLabel(month)}${month.complete ? "" : " · incomplete"}` });
			if (month.path === chosen.path) option.selected = true;
		}
		select.addEventListener("change", () => this.set({ bankMonth: select.value }));
	}

	private bankScreen(body: HTMLElement, months: BankMonth[]): void {
		const month = this.bankMonth(months);
		if (!month) {
			const el = body.createDiv({ cls: "fm-empty" });
			el.createDiv({ cls: "fm-empty-title", text: "No bank month yet" });
			el.createDiv({
				text: `A bank month is a note with finance: bank and a period, made from your bank exports when a month is closed. It holds the checks, the totals, the net per account and a table of lines. Expected in ${bankFolder(this.plugin.settings) || "the vault root"}.`,
			});
			return;
		}
		const head = this.section(body, this.monthLabel(month));
		const title = head.querySelector(".fm-section-head") ?? head;
		if (!month.complete) title.createSpan({ cls: "fm-badge is-warning", text: "Incomplete" });
		const tools = title.createDiv({ cls: "fm-actions" });
		this.monthSelect(tools, months, month);
		const open = tools.createEl("button", { cls: "fm-chip", attr: { type: "button" } });
		setIcon(open.createSpan(), "file-text");
		open.createSpan({ text: "Open note" });
		open.addEventListener("click", () => void this.plugin.openNote(month.path));
		if (!month.complete) head.createDiv({ cls: "fm-muted", text: "The exports do not cover the whole month yet." });

		const checks = head.createDiv({ cls: "fm-checks", attr: { role: "list", "aria-label": "Checks" } });
		for (const check of CHECKS) {
			const value = month.checks[check.field];
			const item = checks.createDiv({ cls: ["fm-check", value === true ? "is-good" : value === false ? "is-bad" : ""], attr: { role: "listitem" } });
			setIcon(item.createSpan({ cls: "fm-check-icon" }), value === true ? "circle-check" : value === false ? "circle-x" : "circle-help");
			const words = item.createDiv();
			words.createDiv({ cls: "fm-check-label", text: `${check.label}: ${value === true ? "pass" : value === false ? "fail" : "unknown"}` });
			words.createDiv({ cls: "fm-muted fm-check-hint", text: check.hint });
		}

		// Compared with the latest month before it that has a period of its own.
		const before = [...months].reverse().find((m) => m.period && month.period && m.period < month.period) ?? null;
		const delta = (now: number | null, was: number | null | undefined) => (now !== null && was !== null && was !== undefined ? now - was : null);
		const cards = head.createDiv({ cls: "fm-cards" });
		const versus = before ? `Compared with ${this.monthLabel(before)}` : undefined;
		const card = (label: string, cents: number | null, was: number | null | undefined, sense: Sense, sub?: string) => {
			if (cents !== null) this.card(cards, label, cents, delta(cents, was), sense, sub);
		};
		card("Inflow", month.inflow, before?.inflow, "up", versus);
		card("Spent", month.spent, before?.spent, "down");
		card("Net change", month.netChange, before?.netChange, "up", "Across all accounts");
		card("Net worth change", month.netWorthChange, before?.netWorthChange, "up");
		card("Paid into positions", month.paidIntoPositions, before?.paidIntoPositions, "up", "Savings and repayments");
		card("Interest", month.interest, before?.interest, null);

		if (month.problems.length) {
			const problems = head.createDiv({ cls: "fm-problems" });
			for (const problem of month.problems) problems.createDiv({ text: problem });
		}

		if (month.accounts.length) {
			const section = this.section(body, "Per account", "The net change on each account this month");
			const table = section.createDiv({ cls: "fm-table-wrap" }).createEl("table", { cls: "fm-table" });
			const row = table.createEl("thead").createEl("tr");
			row.createEl("th", { text: "Account" });
			row.createEl("th", { cls: "fm-num", text: "Net" });
			const tbody = table.createEl("tbody");
			for (const account of month.accounts) {
				const tr = tbody.createEl("tr");
				tr.createEl("th", { text: account.account, attr: { scope: "row" } });
				const td = tr.createEl("td", { cls: "fm-num" });
				td.createSpan({ cls: account.cents < 0 ? "fm-negative" : "", text: this.plugin.money(account.cents) });
			}
			if (month.accounts.length > 1) {
				const tr = tbody.createEl("tr", { cls: "fm-row-total" });
				tr.createEl("th", { text: "Total", attr: { scope: "row" } });
				tr.createEl("td", { cls: "fm-num", text: this.plugin.money(month.accounts.reduce((sum, a) => sum + a.cents, 0)) });
			}
		}

		this.bankTrend(body, months);
		this.monthList(body, months, month);
	}

	/** Inflow and spending per month; an incomplete month is an open dot. */
	private bankTrend(body: HTMLElement, months: BankMonth[]): void {
		// Only months with both totals; one period counts once (the last note of it).
		const byPeriod = new Map(months.filter((m) => m.period && m.inflow !== null && m.spent !== null).map((m) => [m.period, m]));
		const dated = [...byPeriod.values()];
		if (dated.length < 2) return;
		const section = this.section(body, "Inflow and spending", "Per bank month");
		const day = (month: string) => Date.parse(`${month}-01T00:00:00Z`) / 86400000;
		const long = dated.length > 18;
		const newYear = (index: number) => index === 0 || dated[index - 1].period.slice(0, 4) !== dated[index].period.slice(0, 4);
		const points: LinePoint[] = dated.map((m, index) => ({
			x: day(m.period),
			tick: !long ? shortMonth(m.period, newYear(index), this.plugin.locale) : newYear(index) ? m.period.slice(0, 4) : "",
			values: [m.inflow ?? 0, m.spent ?? 0],
			light: !m.complete,
			gap: index > 0 && day(m.period) - day(dated[index - 1].period) > 31,
			tip: (el) => {
				el.createDiv({ cls: "fm-tip-title", text: this.monthLabel(m) });
				if (!m.complete) el.createDiv({ cls: "fm-muted", text: "Incomplete" });
				tipRow(el, "Inflow", m.inflow === null ? "–" : this.plugin.money(m.inflow), "fm-c-income");
				tipRow(el, "Spent", m.spent === null ? "–" : this.plugin.money(m.spent), "fm-c1");
				if (m.netChange !== null) tipRow(el, "Net change", this.plugin.money(m.netChange));
			},
		}));
		const lines = [
			{ label: "Inflow", colour: "fm-c-income" },
			{ label: "Spent", colour: "fm-c1" },
		];
		lineChart(section, points, lines, (cents) => this.plugin.money(cents, true), "Inflow and spending per bank month");
		legend(section, [...lines.map((l) => ({ ...l, shape: "line" as const })), ...(dated.some((m) => !m.complete) ? [{ label: "Open dot: incomplete", colour: "fm-c-other", shape: "light" as const }] : [])]);
	}

	/** Every bank month, newest first; a click opens its note. */
	private monthList(body: HTMLElement, months: BankMonth[], shown: BankMonth): void {
		const section = this.section(body, "Months", "Click a month to open its note");
		const table = section.createDiv({ cls: "fm-table-wrap" }).createEl("table", { cls: "fm-table" });
		const head = table.createEl("thead").createEl("tr");
		for (const [text, num] of [["Month", false], ["Inflow", true], ["Spent", true], ["Net change", true], ["Checks", false]] as [string, boolean][]) head.createEl("th", { cls: num ? "fm-num" : "", text });
		const tbody = table.createEl("tbody");
		const money = (cents: number | null) => (cents === null ? "–" : this.plugin.money(cents));
		for (const month of [...months].reverse()) {
			const tr = tbody.createEl("tr", { cls: ["fm-row-month", month.path === shown.path ? "is-active" : ""] });
			const th = tr.createEl("th", { attr: { scope: "row" } });
			const link = th.createEl("button", { cls: "fm-link", text: this.monthLabel(month), attr: { type: "button", "aria-label": `Open the note of ${this.monthLabel(month)}` } });
			if (!month.complete) th.createSpan({ cls: "fm-badge is-warning", text: "Incomplete" });
			tr.createEl("td", { cls: "fm-num", text: money(month.inflow) });
			tr.createEl("td", { cls: "fm-num", text: money(month.spent) });
			tr.createEl("td", { cls: "fm-num", text: money(month.netChange) });
			const pass = checksPass(month.checks);
			const failed = CHECKS.filter((c) => month.checks[c.field] === false).map((c) => c.label.toLowerCase());
			const td = tr.createEl("td");
			const mark = td.createSpan({ cls: ["fm-check-mark", pass ? "is-good" : failed.length ? "is-bad" : ""] });
			setIcon(mark, pass ? "circle-check" : failed.length ? "circle-x" : "circle-help");
			td.createSpan({ text: pass ? "All pass" : failed.length ? `Failed: ${failed.join(", ")}` : "Unknown" });
			const openNote = () => void this.plugin.openNote(month.path);
			tr.addEventListener("click", openNote);
			link.addEventListener("click", (event) => {
				event.stopPropagation();
				openNote();
			});
		}
	}

	// --- Budget and actual ---

	/** One bank month next to the budget that counts in it, per category; per key when a category is opened. */
	private budgetActual(body: HTMLElement, all: Snapshot[]): void {
		const months = this.plugin.bankMonths().filter((m) => m.period);
		const month = this.bankMonth(months);
		if (!month) return;
		const rules = this.plugin.settings.categories;
		const result = budgetActual(month, all, rules);
		const section = this.section(body, "Budget and actual", "A bank month next to the budget that counts in it");
		const bar = section.createDiv({ cls: "fm-extra" });
		this.monthSelect(bar, months, month);
		if (!month.complete) bar.createSpan({ cls: "fm-badge is-warning", text: "Incomplete" });
		const budget = result.budget;
		const sub = bar.createSpan({ cls: "fm-muted" });
		if (budget) {
			sub.appendText("Budget: ");
			const link = sub.createEl("button", { cls: "fm-link", text: budget.name, attr: { type: "button", "aria-label": `Open snapshot ${budget.name}` } });
			link.addEventListener("click", () => this.select(budget));
		} else sub.setText("No budget counts in this month.");
		if (!result.rows.length) {
			section.createDiv({ cls: "fm-muted", text: "This month has no lines yet." });
			return;
		}
		const sense = (row: CategoryRow): Sense => (row.role === "income" || row.role === "savings" ? "up" : "down");
		const table = section.createDiv({ cls: "fm-table-wrap" }).createEl("table", { cls: "fm-table fm-budget-actual" });
		const head = table.createEl("thead").createEl("tr");
		head.createEl("th", { text: "" });
		for (const text of ["Budget", "Actual", "Difference"]) head.createEl("th", { cls: "fm-num", text });
		const tbody = table.createEl("tbody");
		const values = (tr: HTMLElement, planned: number, actual: number, delta: number, way: Sense) => {
			tr.createEl("td", { cls: "fm-num", text: this.plugin.money(planned) });
			tr.createEl("td", { cls: "fm-num", text: this.plugin.money(actual) });
			const td = tr.createEl("td", { cls: "fm-num" });
			if (delta === 0) td.createSpan({ cls: "fm-muted", text: "–" });
			else this.deltaEl(td, delta, way);
		};
		const total = (label: string, rows: CategoryRow[], way: Sense) => {
			if (!rows.length) return;
			const tr = tbody.createEl("tr", { cls: "fm-row-total" });
			tr.createEl("th", { text: label, attr: { scope: "row" } });
			const planned = rows.reduce((sum, r) => sum + r.budget, 0);
			const actual = rows.reduce((sum, r) => sum + r.actual, 0);
			values(tr, planned, actual, actual - planned, way);
		};
		total("Income", result.rows.filter((r) => r.role === "income"), "up");
		total("Money out", result.rows.filter((r) => r.role !== "income"), "down");
		for (const row of result.rows) {
			const id = `actual:${row.category.toLowerCase()}`;
			const open = this.open.has(id);
			const tr = tbody.createEl("tr", { cls: "fm-row-group" });
			const th = tr.createEl("th", { attr: { scope: "row" } });
			const toggle = th.createEl("button", { cls: "fm-toggle", attr: { type: "button", "aria-expanded": String(open) } });
			setIcon(toggle.createSpan({ cls: "fm-toggle-icon" }), open ? "chevron-down" : "chevron-right");
			if (row.role === "expense" || row.role === "savings") toggle.createSpan({ cls: ["fm-swatch", this.categoryColour(row.category)] });
			toggle.createSpan({ text: row.category || "No category" });
			toggle.createSpan({ cls: "fm-count", text: String(row.keys.length) });
			const flip = () => {
				if (open) this.open.delete(id);
				else this.open.add(id);
				this.render();
			};
			tr.addEventListener("click", flip);
			toggle.addEventListener("click", (event) => {
				event.stopPropagation();
				flip();
			});
			values(tr, row.budget, row.actual, row.delta, sense(row));
			if (!open) continue;
			for (const key of row.keys) {
				const line = tbody.createEl("tr", { cls: "fm-row-line" });
				const name = line.createEl("th", { attr: { scope: "row" } });
				name.createSpan({ text: key.label });
				if (key.lines.length > 1 || (key.lines.length === 1 && key.lines[0].label !== key.label)) name.createSpan({ cls: "fm-muted fm-line-sub", text: ` · ${key.lines.length} ${key.lines.length === 1 ? "line" : "lines"}` });
				values(line, key.budget, key.actual, key.delta, sense(row));
			}
		}
	}

	// --- Balance dashboard ---

	private balanceDashboard(body: HTMLElement, all: Snapshot[]): void {
		const snapshots = timeline(all);
		if (!snapshots.length) {
			this.noTimeline(body);
			this.estimate(body, all);
			this.positions(body, all);
			this.compare(body, snapshots, all);
			return;
		}
		const now = this.current(snapshots);
		const before = previousOf(now, snapshots);
		const totals = balanceTotals(now.lines);
		const old = before ? balanceTotals(before.lines) : null;
		const head = this.section(body, "Where you stand", this.nameAndTime(now, atLabel(now.at, this.plugin.locale)));
		this.badge(head.querySelector(".fm-section-head") ?? head, now);
		const cards = head.createDiv({ cls: "fm-cards" });
		this.card(cards, "Net worth", totals.net, old ? totals.net - old.net : null, "up", before ? `Compared with ${before.name}` : undefined);
		this.card(cards, "Assets", totals.assets, old ? totals.assets - old.assets : null, "up");
		this.card(cards, "Debts", totals.debts, old ? totals.debts - old.debts : null, "down");

		const dated = snapshots.filter((s) => s.at);
		if (dated.length > 1) {
			const section = this.section(body, "Over time");
			const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86400000;
			const points: LinePoint[] = dated.map((s) => {
				const t = balanceTotals(s.lines);
				return {
					x: day(s.at),
					tick: shortMonth(s.at.slice(0, 7), true, this.plugin.locale),
					values: [t.net, t.assets, t.debts],
					light: s.status === "projection",
					tip: (el) => {
						el.createDiv({ cls: "fm-tip-title", text: s.name });
						el.createDiv({ cls: "fm-muted", text: `${atLabel(s.at, this.plugin.locale)}${s.status === "projection" ? " · projection" : ""}` });
						tipRow(el, "Net worth", this.plugin.money(t.net), "fm-c-net");
						tipRow(el, "Assets", this.plugin.money(t.assets), "fm-c0");
						tipRow(el, "Debts", this.plugin.money(t.debts), "fm-c1");
					},
				};
			});
			const lines = [
				{ label: "Net worth", colour: "fm-c-net" },
				{ label: "Assets", colour: "fm-c0" },
				{ label: "Debts", colour: "fm-c1" },
			];
			lineChart(section, points, lines, (cents) => this.plugin.money(cents, true), "Net worth, assets and debts per snapshot");
			legend(section, [...lines.map((l) => ({ ...l, shape: "line" as const })), ...(dated.some((s) => s.status === "projection") ? [{ label: "Open dot: projection", colour: "fm-c-other", shape: "light" as const }] : [])]);
		}
		this.estimate(body, all);
		this.positions(body, all);
		this.compare(body, snapshots, all);
		this.changes(body, snapshots);
	}

	// --- Estimate per month ---

	/** Net worth per month from every balance noted; only shown when there is more than the complete snapshots. */
	private estimate(body: HTMLElement, all: Snapshot[]): void {
		const series = this.plugin.series();
		if (!series.length && !all.some((s) => s.partial && s.status === "actual")) return;
		const months = netWorthEstimate(all, series);
		if (months.length < 3) return;
		const section = this.section(body, "Estimate per month", `The last known balance of every position, for at most ${ESTIMATE_MONTHS / 12} years after it was noted. Months in which too little is known are left out.`);
		const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86400000;
		const long = months.length > 18;
		const newYear = (index: number) => index === 0 || months[index - 1].date.slice(0, 4) !== months[index].date.slice(0, 4);
		const points: LinePoint[] = months.map((m, index) => ({
			x: day(m.date),
			tick: !long ? shortMonth(m.date.slice(0, 7), newYear(index), this.plugin.locale) : newYear(index) ? m.date.slice(0, 4) : "",
			values: [m.net, m.assets, m.debts],
			light: false,
			// A month that was left out breaks the line.
			gap: index > 0 && day(m.date) - day(months[index - 1].date) > 31,
			tip: (el) => {
				el.createDiv({ cls: "fm-tip-title", text: atLabel(m.date.slice(0, 7), this.plugin.locale) });
				el.createDiv({ cls: "fm-muted", text: `Estimate from ${m.positions} ${m.positions === 1 ? "position" : "positions"}` });
				tipRow(el, "Net worth", this.plugin.money(m.net), "fm-c-net");
				tipRow(el, "Assets", this.plugin.money(m.assets), "fm-c0");
				tipRow(el, "Debts", this.plugin.money(m.debts), "fm-c1");
			},
		}));
		const lines = [
			{ label: "Net worth", colour: "fm-c-net" },
			{ label: "Assets", colour: "fm-c0" },
			{ label: "Debts", colour: "fm-c1" },
		];
		lineChart(section, points, lines, (cents) => this.plugin.money(cents, true), "Estimated net worth, assets and debts per month");
		legend(section, lines.map((l) => ({ ...l, shape: "line" as const })));
	}

	// --- Per position ---

	/** The balances of one position over time, from every snapshot that says how it was and from the balance series. */
	private positions(body: HTMLElement, all: Snapshot[]): void {
		const trends = positionTrends(all, this.plugin.series())
			.filter((t) => t.points.length > 0)
			.sort((a, b) => (a.type === b.type ? 0 : a.type === "asset" ? -1 : 1) || b.points[b.points.length - 1].cents - a.points[a.points.length - 1].cents);
		if (!trends.some((t) => t.points.length > 1)) return;
		const section = this.section(body, "Per position", "Every balance you noted, also from incomplete snapshots and balance notes");
		const chosen = trends.find((t) => t.key === this.state.position) ?? [...trends].sort((a, b) => b.points.length - a.points.length)[0];
		const list = section.createDiv({ cls: "fm-positions", attr: { role: "tablist", "aria-label": "Position" } });
		for (const trend of trends) {
			const active = trend.key === chosen.key;
			const last = trend.points[trend.points.length - 1];
			const chip = list.createEl("button", { cls: ["fm-pick", active ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(active), type: "button" } });
			chip.createDiv({ cls: "fm-pick-name", text: trend.label });
			chip.createDiv({ cls: "fm-pick-sub", text: `${trend.type === "debt" ? "Debt" : "Asset"} · ${this.plugin.money(last.cents, true)} · ${trend.points.length}×` });
			chip.addEventListener("click", () => this.set({ position: trend.key }));
		}
		this.positionChart(section, chosen);
	}

	private positionChart(section: HTMLElement, trend: PositionTrend): void {
		const first = trend.points[0];
		const last = trend.points[trend.points.length - 1];
		const head = section.createDiv({ cls: "fm-position-head" });
		head.createSpan({ cls: "fm-position-name", text: trend.label });
		const facts = [trend.type === "debt" ? "Debt" : "Asset", trend.group, trend.owner].filter(Boolean).join(" · ");
		head.createSpan({ cls: "fm-muted", text: facts });
		const sum = section.createDiv({ cls: "fm-position-sum" });
		sum.createSpan({ text: `${this.plugin.money(last.cents)} on ${atLabel(last.date, this.plugin.locale)}` });
		if (trend.points.length > 1) {
			this.deltaEl(sum, last.cents - first.cents, trend.type === "debt" ? "down" : "up");
			sum.createSpan({ cls: "fm-muted", text: `since ${atLabel(first.date, this.plugin.locale)} (${this.plugin.money(first.cents)})` });
		}
		for (const one of this.plugin.series().filter((s) => s.key === trend.key && s.problems.length)) {
			const problems = section.createDiv({ cls: "fm-problems" });
			for (const problem of one.problems) problems.createDiv({ text: `${one.label}: ${problem}` });
		}
		if (trend.points.length < 2) return;
		const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86400000;
		const years = last.date.slice(0, 4) !== first.date.slice(0, 4);
		// A long history names each year once, at its first balance.
		const long = years && trend.points.length > 12;
		const points: LinePoint[] = trend.points.map((p, index) => ({
			x: day(p.date),
			tick: !long ? shortMonth(p.date.slice(0, 7), true, this.plugin.locale) : index === 0 || trend.points[index - 1].date.slice(0, 4) !== p.date.slice(0, 4) ? p.date.slice(0, 4) : "",
			values: [p.cents],
			light: false,
			tip: (el) => {
				el.createDiv({ cls: "fm-tip-title", text: atLabel(p.date, this.plugin.locale) });
				if (p.note) el.createDiv({ cls: "fm-muted", text: p.note });
				tipRow(el, trend.label, this.plugin.money(p.cents), trend.type === "debt" ? "fm-c1" : "fm-c0");
			},
		}));
		lineChart(section, points, [{ label: "", colour: trend.type === "debt" ? "fm-c1" : "fm-c0" }], (cents) => this.plugin.money(cents, true), `The balance of ${trend.label} over time`);
	}

	// --- Side by side ---

	/** The latest snapshots of the timeline side by side, followed by the scenarios and incomplete snapshots you add. */
	private compare(body: HTMLElement, line: Snapshot[], all: Snapshot[]): void {
		const kind = this.state.kind;
		const rules = this.plugin.settings.categories;
		const base = line.slice(-COMPARE);
		const others = all.filter((s) => shelfOf(s) !== "timeline");
		const added = (this.state.extra[kind] ?? []).map((path) => others.find((s) => s.path === path)).filter((s): s is Snapshot => !!s);
		const snapshots = [...base, ...added];
		if (!snapshots.length && !others.length) return;
		const section = this.section(body, "Side by side", line.length > COMPARE ? `The latest ${COMPARE} of ${line.length} snapshots in the timeline. Click a row to open it.` : "Click a row to open it.");
		if (others.length) {
			const bar = section.createDiv({ cls: "fm-extra" });
			const setExtra = (paths: string[]) => this.set({ extra: { ...this.state.extra, [kind]: paths } });
			for (const snapshot of added) {
				const chip = bar.createEl("button", { cls: "fm-chip", attr: { type: "button", "aria-label": `Remove ${snapshot.name} from the comparison` } });
				chip.createSpan({ text: snapshot.name });
				setIcon(chip.createSpan(), "x");
				chip.addEventListener("click", () => setExtra(added.filter((s) => s.path !== snapshot.path).map((s) => s.path)));
			}
			const free = others.filter((s) => !added.includes(s));
			if (free.length) {
				const select = bar.createEl("select", { cls: "dropdown", attr: { "aria-label": "Add a scenario or an incomplete snapshot to the comparison" } });
				select.createEl("option", { value: "", text: added.length ? "Add another…" : "Compare with a scenario…" });
				for (const snapshot of [...free].reverse()) select.createEl("option", { value: snapshot.path, text: `${snapshot.name}${snapshot.at ? ` · ${kind === "budget" ? shortMonth(snapshot.at, true, this.plugin.locale) : snapshot.at}` : ""}${snapshot.partial ? " · incomplete" : ""}` });
				select.addEventListener("change", () => {
					if (select.value) setExtra([...added.map((s) => s.path), select.value]);
				});
			}
		}
		if (!snapshots.length) return;
		// What a column is compared with: the one before it. An added scenario is compared with the snapshot of the
		// timeline that counts in its month, as on the snapshots screen, when that one is shown. An incomplete
		// snapshot is compared with nothing: its totals miss lines.
		const references = snapshots.map((snapshot, index) => {
			if (index < base.length) return index - 1;
			if (snapshot.partial) return -1;
			const before = previousOf(snapshot, all);
			return before ? base.findIndex((s) => s.path === before.path) : -1;
		});
		const reference = (index: number) => references[index] ?? -1;
		const table = section.createDiv({ cls: "fm-table-wrap" }).createEl("table", { cls: "fm-table" });
		const headRow = table.createEl("thead").createEl("tr");
		headRow.createEl("th", { text: "" });
		for (const snapshot of snapshots) {
			const th = headRow.createEl("th", { cls: "fm-num" });
			const link = th.createEl("button", { cls: "fm-link", text: snapshot.name, attr: { type: "button", "aria-label": `Open snapshot ${snapshot.name}` } });
			link.addEventListener("click", () => this.select(snapshot));
			const sub = th.createDiv({ cls: "fm-muted fm-th-sub", text: snapshot.at ? (kind === "budget" ? shortMonth(snapshot.at, true, this.plugin.locale) : snapshot.at) : "No date" });
			sub.appendText(this.marks(snapshot));
		}
		const tbody = table.createEl("tbody");
		const cells = (tr: HTMLElement, values: (number | null)[], sense: Sense) => {
			for (const [index, value] of values.entries()) {
				const td = tr.createEl("td", { cls: "fm-num" });
				if (value === null) {
					td.createSpan({ cls: "fm-muted", text: "–" });
					continue;
				}
				td.createDiv({ text: this.plugin.money(value) });
				const before = reference(index) >= 0 ? (values[reference(index)] ?? 0) : null;
				if (before !== null && value !== before) this.deltaEl(td.createDiv({ cls: "fm-cell-delta" }), value - before, sense);
			}
		};
		const total = (label: string, values: number[], sense: Sense) => {
			const tr = tbody.createEl("tr", { cls: "fm-row-total" });
			tr.createEl("th", { text: label, attr: { scope: "row" } });
			cells(tr, values, sense);
		};
		const group = (id: string, label: string, rows: CompareRow[], sense: Sense, colour?: string) => {
			const open = this.open.has(id);
			const tr = tbody.createEl("tr", { cls: "fm-row-group" });
			const th = tr.createEl("th", { attr: { scope: "row" } });
			const toggle = th.createEl("button", { cls: "fm-toggle", attr: { type: "button", "aria-expanded": String(open) } });
			setIcon(toggle.createSpan({ cls: "fm-toggle-icon" }), open ? "chevron-down" : "chevron-right");
			if (colour) toggle.createSpan({ cls: ["fm-swatch", colour] });
			toggle.createSpan({ text: label });
			toggle.createSpan({ cls: "fm-count", text: String(rows.length) });
			const flip = () => {
				if (open) this.open.delete(id);
				else this.open.add(id);
				this.render();
			};
			tr.addEventListener("click", flip);
			toggle.addEventListener("click", (event) => {
				event.stopPropagation();
				flip();
			});
			cells(tr, snapshots.map((_, i) => (rows.some((r) => r.cents[i] !== null) ? rows.reduce((sum, r) => sum + (r.cents[i] ?? 0), 0) : null)), sense);
			if (!open) return;
			for (const row of rows) {
				const line = tbody.createEl("tr", { cls: "fm-row-line" });
				line.createEl("th", { text: row.label, attr: { scope: "row" } });
				cells(line, row.cents, sense);
			}
		};
		const rows = compareRows(snapshots);
		if (kind === "budget") {
			const totals = snapshots.map((s) => budgetTotals(linesIn(s, s.at), rules));
			total("Income", totals.map((t) => t.income), "up");
			total("Fixed costs", totals.map((t) => t.expenses), "down");
			total("Savings", totals.map((t) => t.savings), "up");
			total("Free for living", totals.map((t) => t.free), "up");
			const unpaid = snapshots.map((s) => linesIn(s, s.at).reduce((sum, l) => (stepOf(l, rules) === "reserve" ? sum + l.cents : sum), 0));
			if (unpaid.some((cents) => cents)) total("Upkeep and depreciation, not paid", unpaid, "down");
			const categories = categoryOrder(rows.map((r) => r.category), rules);
			if (rows.some((r) => !r.category)) categories.push("");
			for (const category of categories) {
				const role = roleOf(category, rules);
				const mine = rows.filter((r) => r.category.toLowerCase() === category.toLowerCase());
				group(`budget:${category.toLowerCase()}`, category || "No category", mine, role === "expense" ? "down" : role === "living" ? null : "up", role === "income" || role === "living" ? undefined : this.categoryColour(category));
			}
		} else {
			const totals = snapshots.map((s) => balanceTotals(s.lines));
			total("Net worth", totals.map((t) => t.net), "up");
			for (const type of ["asset", "debt"] as PositionType[]) {
				total(TYPE_LABEL[type], totals.map((t) => (type === "asset" ? t.assets : t.debts)), type === "asset" ? "up" : "down");
				const typed = rows.filter((r) => r.type === type);
				for (const name of categoryOrder(typed.map((r) => r.category), []))
					group(`balance:${type}:${name.toLowerCase()}`, name, typed.filter((r) => r.category.toLowerCase() === name.toLowerCase()), type === "asset" ? "up" : "down");
				const loose = typed.filter((r) => !r.category);
				if (loose.length) group(`balance:${type}:`, "No group", loose, type === "asset" ? "up" : "down");
			}
		}
	}

	// --- Changes ---

	private changes(body: HTMLElement, all: Snapshot[]): void {
		if (all.length < 2) return;
		const rules = this.plugin.settings.categories;
		const section = this.section(body, "What changed", "From one snapshot to the next, largest first");
		const steps = all.slice(-4);
		for (let i = steps.length - 1; i > 0; i--) {
			const after = steps[i];
			const before = steps[i - 1];
			const changes = diffLines(priorLines(before, after), linesIn(after, after.at));
			const block = section.createDiv({ cls: "fm-change-block" });
			const title = block.createDiv({ cls: "fm-change-title" });
			title.createSpan({ text: `${after.name} ` });
			title.createSpan({ cls: "fm-muted", text: `compared with ${before.name}` });
			if (!changes.length) {
				block.createDiv({ cls: "fm-muted", text: "The same lines and amounts." });
				continue;
			}
			const list = block.createDiv({ cls: "fm-changes" });
			for (const change of changes.slice(0, 8)) {
				const row = list.createDiv({ cls: "fm-change" });
				const name = row.createDiv({ cls: "fm-change-name" });
				name.createSpan({ text: change.label });
				name.createSpan({ cls: "fm-muted", text: change.before === null ? " · new" : change.after === null ? " · gone" : "" });
				row.createDiv({ cls: "fm-muted fm-change-from", text: change.before === null || change.after === null ? "" : `${this.plugin.money(change.before)} → ${this.plugin.money(change.after)}` });
				let sense: Sense = null;
				if (this.state.kind === "budget") {
					const role = roleOf(change.category, rules);
					sense = role === "expense" ? "down" : role === "living" ? null : "up";
				} else sense = (after.lines.find((l) => l.key === change.key) ?? before.lines.find((l) => l.key === change.key))?.type === "debt" ? "down" : "up";
				this.deltaEl(row.createDiv({ cls: "fm-change-delta" }), change.delta, sense);
			}
			if (changes.length > 8) block.createDiv({ cls: "fm-muted", text: `And ${changes.length - 8} smaller ${changes.length - 8 === 1 ? "change" : "changes"}.` });
		}
	}

	// --- Snapshots ---

	private snapshotScreen(body: HTMLElement, snapshots: Snapshot[]): void {
		const selected = this.selected(snapshots);
		if (!selected) return;
		const kind = selected.kind;
		const rules = this.plugin.settings.categories;
		const shelf = shelfOf(selected);
		const shelves = (["timeline", "scenario", "partial"] as Shelf[]).map((id) => ({ id, snapshots: snapshots.filter((s) => shelfOf(s) === id) })).filter((s) => s.snapshots.length);
		if (shelves.length > 1) {
			const bar = body.createDiv({ cls: "fm-shelves", attr: { role: "group" } });
			for (const one of shelves) {
				const active = one.id === shelf;
				const button = bar.createEl("button", { cls: ["fm-screen", active ? "is-active" : ""], attr: { "aria-pressed": String(active), type: "button" } });
				button.createSpan({ text: SHELF_LABEL[one.id] });
				button.createSpan({ cls: "fm-count", text: String(one.snapshots.length) });
				button.addEventListener("click", () => this.select(one.id === "timeline" ? this.current(one.snapshots) : one.snapshots[one.snapshots.length - 1]));
			}
		}
		// The budget's timeline is a year of months; everything else is a row of snapshots, oldest first.
		const month = kind === "budget" && shelf === "timeline" && selected.at ? this.shownMonth(selected, snapshots) : null;
		if (month) this.months(body, snapshots, selected, month);
		else this.picker(body, snapshots.filter((s) => shelfOf(s) === shelf), selected);

		const panel = body.createDiv({ cls: "fm-section" });
		const head = panel.createDiv({ cls: "fm-snapshot-head" });
		const title = head.createDiv({ cls: "fm-snapshot-title" });
		const carried = month !== null && month !== selected.at;
		title.createEl("h3", { text: carried ? atLabel(month, this.plugin.locale) : selected.name });
		this.badge(title, selected);
		const next = timeline(snapshots).find((s) => s.at > selected.at);
		const period =
			shelf === "scenario"
				? `A scenario${selected.at ? ` for ${atLabel(selected.at, this.plugin.locale)}` : ""}. It does not count in the timeline; put it next to it under Side by side.`
				: shelf === "partial"
					? `Incomplete${selected.at ? `, ${atLabel(selected.at, this.plugin.locale)}` : ""}. It does not count in the totals over time.`
					: carried
				? `Carried on from ${selected.name}: a change here also changes the months since ${atLabel(selected.at, this.plugin.locale)}.`
				: kind === "budget"
				? selected.at
					? `Counts from ${atLabel(selected.at, this.plugin.locale)}${next ? ` until ${next.name} starts in ${atLabel(next.at, this.plugin.locale)}` : ""}`
					: "No first month yet"
				: selected.at
					? `Balances on ${atLabel(selected.at, this.plugin.locale)}`
					: "No date yet";
		title.createDiv({ cls: "fm-muted", text: period });
		const actions = head.createDiv({ cls: "fm-actions" });
		const action = (label: string, icon: string, run: () => void) => {
			const button = actions.createEl("button", { cls: "fm-chip", attr: { type: "button" } });
			setIcon(button.createSpan(), icon);
			button.createSpan({ text: label });
			button.addEventListener("click", run);
		};
		action("Edit", "pencil", () => new NewSnapshotModal(this.plugin.app, this.plugin, kind, selected, true).open());
		if (carried) action("New snapshot from this month", "copy-plus", () => this.newSnapshot(selected, month));
		else action("Copy to new", "copy-plus", () => this.newSnapshot(selected));
		action("Open note", "file-text", () => void this.plugin.openNote(selected.path));

		if (selected.problems.length) {
			const problems = panel.createDiv({ cls: "fm-problems" });
			for (const problem of selected.problems) problems.createDiv({ text: problem });
		}

		// A month is compared with the month before it, a scenario or an incomplete snapshot with the snapshot before it.
		const lastMonth = month ? shiftMonth(month, -1) : "";
		const monthBefore = month ? budgetFor(snapshots, lastMonth) : null;
		const before = monthBefore ?? previousOf(selected, snapshots);
		const earlier = !before ? [] : monthBefore ? linesIn(monthBefore, lastMonth) : priorLines(before, selected);
		const now = kind === "budget" ? linesIn(selected, month ?? selected.at) : selected.lines;
		// The totals of an incomplete snapshot miss lines, so only its lines are compared.
		const whole = !selected.partial;
		const cards = panel.createDiv({ cls: "fm-cards is-compact" });
		if (kind === "budget") {
			const t = budgetTotals(now, rules);
			const o = before && whole ? budgetTotals(earlier, rules) : null;
			this.card(cards, "Income", t.income, o ? t.income - o.income : null, "up");
			this.card(cards, "Fixed costs", t.expenses, o ? t.expenses - o.expenses : null, "down");
			this.card(cards, "Savings", t.savings, o ? t.savings - o.savings : null, "up");
			this.card(cards, "Free for living", t.free, o ? t.free - o.free : null, "up");
			if (t.living) this.card(cards, "Left after living", t.left, o ? t.left - o.left : null, "up");
		} else {
			const t = balanceTotals(selected.lines);
			const o = before && whole ? balanceTotals(before.lines) : null;
			this.card(cards, "Net worth", t.net, o ? t.net - o.net : null, "up");
			this.card(cards, "Assets", t.assets, o ? t.assets - o.assets : null, "up");
			this.card(cards, "Debts", t.debts, o ? t.debts - o.debts : null, "down");
		}
		if (before) panel.createDiv({ cls: "fm-muted fm-versus", text: `Changes are compared with ${monthBefore ? atLabel(lastMonth, this.plugin.locale) : before.name}.` });

		const old = new Map(earlier.map((l) => [l.key, l]));
		const lines = panel.createDiv({ cls: "fm-lines" });
		const groupEl = (label: string, sub: string, cents: number, preset: { category?: string; type?: PositionType }, items: Line[], sense: Sense, colour?: string) => {
			const group = lines.createDiv({ cls: "fm-group" });
			const top = group.createDiv({ cls: "fm-group-head" });
			const name = top.createDiv({ cls: "fm-group-name" });
			if (colour) name.createSpan({ cls: ["fm-swatch", colour] });
			name.createSpan({ text: label });
			if (sub) name.createSpan({ cls: "fm-muted", text: sub });
			top.createDiv({ cls: "fm-group-sum", text: this.plugin.money(cents) });
			const add = top.createEl("button", { cls: "fm-icon-button", attr: { type: "button", "aria-label": `Add a ${KIND_INFO[kind].line.toLowerCase()} to ${label}` } });
			setIcon(add, "plus");
			add.addEventListener("click", () => new LineModal(this.plugin.app, this.plugin, selected, null, preset).open());
			const units = byUnit(items);
			for (const part of units) {
				// One sum per home, as soon as a line says which home it belongs to.
				if (kind === "budget" && (units.length > 1 || part.unit)) {
					const sub = group.createDiv({ cls: "fm-unit-head" });
					sub.createSpan({ text: part.unit || "Not assigned" });
					sub.createSpan({ cls: "fm-group-sum", text: this.plugin.money(part.lines.reduce((t, l) => t + l.cents, 0)) });
				}
				for (const line of part.lines) this.lineRow(group, selected, line, old.get(line.key) ?? null, !!before, sense, month ?? selected.at);
			}
			for (const line of ended.filter((l) => l.category.toLowerCase() === (preset.category ?? "").toLowerCase())) this.lineRow(group, selected, line, null, false, sense, month ?? selected.at);
		};
		// Lines that stopped stay in sight below the others, so the stop can be taken back.
		const ended = kind === "budget" ? selected.lines.filter((l) => hasStopped(l, month ?? selected.at)) : [];
		if (kind === "budget") {
			for (const g of byCategory([...now, ...ended], categoryOrder([...now, ...ended].map((l) => l.category), rules)).map((g) => ({ ...g, lines: g.lines.filter((l) => !ended.includes(l)) }))) {
				const role = roleOf(g.category, rules);
				groupEl(g.category || "No category", ROLE_LABEL[role].toLowerCase() === g.category.toLowerCase() ? "" : ROLE_LABEL[role], g.lines.reduce((t, l) => t + l.cents, 0), { category: g.category }, g.lines, role === "expense" ? "down" : role === "living" ? null : "up", role === "income" || role === "living" ? undefined : this.categoryColour(g.category));
			}
		} else {
			for (const type of ["asset", "debt"] as PositionType[]) {
				const typed = selected.lines.filter((l) => l.type === type);
				for (const g of byCategory(typed, categoryOrder(typed.map((l) => l.category), []))) groupEl(g.category || "No group", TYPE_LABEL[type], g.cents, { category: g.category, type }, g.lines, type === "asset" ? "up" : "down");
			}
		}
		const gone = [...old.values()].filter((l) => !now.some((n) => n.key === l.key) && !ended.some((n) => n.key === l.key));
		if (gone.length && whole) panel.createDiv({ cls: "fm-muted fm-gone", text: `No longer here: ${gone.map((l) => `${l.label} (${this.plugin.money(l.cents)})`).join(", ")}.` });
		const add = panel.createEl("button", { cls: "fm-chip fm-add-line", attr: { type: "button" } });
		setIcon(add.createSpan(), "plus");
		add.createSpan({ text: `Add ${KIND_INFO[kind].line.toLowerCase()}` });
		add.addEventListener("click", () => new LineModal(this.plugin.app, this.plugin, selected, null).open());
	}

	/** The month on screen: the chosen one when the selected snapshot counts in it, else today or the snapshot's first month. */
	private shownMonth(selected: Snapshot, snapshots: Snapshot[]): string {
		const counts = (month: string | null) => month !== null && (month === selected.at || budgetFor(snapshots, month)?.path === selected.path);
		if (counts(this.state.month)) return this.state.month as string;
		const today = dateKey(new Date()).slice(0, 7);
		return this.state.selected.budget !== selected.path && counts(today) ? today : selected.at;
	}

	/** A year as twelve blocks that stay in place, January to December, with what is left in each month. */
	private months(body: HTMLElement, snapshots: Snapshot[], selected: Snapshot, month: string): void {
		const rules = this.plugin.settings.categories;
		const today = dateKey(new Date());
		const box = body.createDiv({ cls: "fm-year" });
		const years = yearsOf(snapshots, today)
			.map((year) => yearFlow(snapshots, year, rules))
			.filter((y) => y.counted > 0);
		const at = years.findIndex((y) => y.year === month.slice(0, 4));
		const head = box.createDiv({ cls: "fm-year-head" });
		const step = (by: number, icon: string, label: string) => {
			const button = head.createEl("button", { cls: "fm-icon-button", attr: { type: "button", "aria-label": label } });
			setIcon(button, icon);
			const to = years[at + by];
			button.disabled = at === -1 || !to;
			// The same month of the other year, or the nearest one with a snapshot.
			button.addEventListener("click", () => {
				const known = to.months.flatMap((m) => (m.flow ? [m.flow] : []));
				const wanted = Number(month.slice(5));
				const near = known.reduce((best, f) => (Math.abs(Number(f.month.slice(5)) - wanted) < Math.abs(Number(best.month.slice(5)) - wanted) ? f : best));
				this.select(near.snapshot, near.month);
			});
		};
		step(-1, "chevron-left", "Previous year");
		head.createSpan({ cls: "fm-year-name", text: month.slice(0, 4) });
		step(1, "chevron-right", "Next year");
		head.createSpan({ cls: "fm-muted", text: "Left after living · a dot marks a new snapshot, dashed is a projection" });
		const grid = box.createDiv({ cls: "fm-months" });
		for (const { month: one, flow } of years[at]?.months ?? []) {
			const active = one === month;
			const block = grid.createEl("button", {
				cls: ["fm-month", active ? "is-active" : "", flow?.snapshot.status === "projection" ? "is-projection" : ""],
				attr: { type: "button", "aria-pressed": String(active) },
			});
			const name = block.createSpan({ cls: "fm-month-name", text: shortMonth(one, false, this.plugin.locale) });
			if (flow?.snapshot.at === one) name.createSpan({ cls: "fm-month-dot" });
			block.createSpan({ cls: ["fm-month-value", flow && flow.afterLiving < 0 ? "fm-negative" : ""], text: flow ? this.plugin.money(flow.afterLiving, true) : "–" });
			block.disabled = !flow;
			if (flow) block.addEventListener("click", () => this.select(flow.snapshot, one));
		}
		// Two snapshots for one month, or one without a month, have no block of their own.
		const twins = snapshots.filter((s) => shelfOf(s) === "timeline" && (!s.at || s.at === selected.at));
		if (twins.length > 1) this.picker(body, twins, selected);
	}

	private picker(body: HTMLElement, snapshots: Snapshot[], selected: Snapshot): void {
		const picker = body.createDiv({ cls: "fm-picker", attr: { role: "tablist" } });
		for (const snapshot of snapshots) {
			const active = snapshot.path === selected.path;
			const chip = picker.createEl("button", { cls: ["fm-pick", active ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(active), type: "button" } });
			chip.createDiv({ cls: "fm-pick-name", text: snapshot.name });
			const sub = chip.createDiv({ cls: "fm-pick-sub", text: snapshot.at ? (snapshot.kind === "budget" ? `From ${shortMonth(snapshot.at, true, this.plugin.locale)}` : atLabel(snapshot.at, this.plugin.locale)) : "No date" });
			if (snapshot.status === "projection") sub.appendText(" · projection");
			chip.addEventListener("click", () => this.select(snapshot));
		}
	}

	private lineRow(parent: HTMLElement, snapshot: Snapshot, line: Line, before: Line | null, compared: boolean, sense: Sense, month: string): void {
		const stopped = snapshot.kind === "budget" && hasStopped(line, month);
		const row = parent.createDiv({ cls: ["fm-line-row", stopped ? "is-stopped" : ""] });
		const edit = () => new LineModal(this.plugin.app, this.plugin, snapshot, line).open();
		const name = row.createEl("button", { cls: "fm-line-name", attr: { type: "button" } });
		name.createSpan({ text: line.label });
		const labels = snapshot.kind === "budget" ? [line.sort, line.leeway ? LEEWAY_LABEL[line.leeway] : "", line.once ? "one-off" : "", line.stopped ? `stopped from ${atLabel(line.stopped, this.plugin.locale)}` : "", stepOf(line, this.plugin.settings.categories) === "reserve" ? "not paid, stays out of the totals" : ""] : [];
		const sub = [line.owner, ...labels, line.note].filter(Boolean).join(" · ");
		if (sub) name.createSpan({ cls: "fm-muted fm-line-sub", text: sub });
		name.addEventListener("click", edit);
		const delta = row.createDiv({ cls: "fm-line-delta" });
		if (compared && !before) delta.createSpan({ cls: "fm-badge", text: "New" });
		else if (before && before.cents !== line.cents) this.deltaEl(delta, line.cents - before.cents, sense);
		const input = row.createEl("input", { cls: "fm-amount", attr: { type: "text", inputmode: "decimal", "aria-label": `Amount of ${line.label}` } });
		const shown = this.plugin.money(line.cents);
		input.value = shown;
		input.dataset.focus = `${snapshot.path}|${line.key}`;
		// The field shows the amount as money and is edited as a plain number, which reads the same in every language.
		const plain = storeAmount(line.cents);
		input.addEventListener("focus", () => {
			if (input.value === shown) input.value = plain;
			input.select();
		});
		input.addEventListener("keydown", (event) => {
			// Enter saves and moves to the next amount, as in a spreadsheet.
			if (event.key === "Enter") {
				event.preventDefault();
				const all = [...this.root.querySelectorAll<HTMLInputElement>("input.fm-amount")];
				const next = all[all.indexOf(input) + 1];
				if (next) next.focus();
				else input.blur();
			}
			if (event.key === "Escape") {
				input.value = shown;
				input.blur();
			}
		});
		// Saved when the field is left, by what it holds: a redraw while typing loses nothing.
		input.addEventListener("blur", () => {
			if (this.drawing || !input.isConnected) return;
			const typed = input.value;
			input.value = shown;
			if (typed === shown || typed === plain) return;
			const cents = parseAmount(typed);
			if (cents === null) {
				new Notice("That amount is not a number.");
				return;
			}
			if (cents === line.cents) return;
			input.value = this.plugin.money(cents);
			void this.plugin.editLines(snapshot.path, (lines) => lines.map((l) => (l.key === line.key ? { ...l, cents } : l)));
		});
		const more = row.createEl("button", { cls: "fm-icon-button", attr: { type: "button", "aria-label": `More for ${line.label}` } });
		setIcon(more, "more-horizontal");
		more.addEventListener("click", (event) => {
			const menu = new Menu();
			menu.addItem((item) => item.setTitle("Edit").setIcon("pencil").onClick(edit));
			if (snapshot.kind === "budget") this.fromHere(menu, snapshot, line, month, stopped);
			menu.addItem((item) =>
				item
					.setTitle("Remove from this snapshot")
					.setIcon("trash-2")
					.onClick(() => void this.plugin.editLines(snapshot.path, (lines) => lines.filter((l) => l.key !== line.key), `${line.label}: removed`)),
			);
			menu.showAtMouseEvent(event);
		});
	}

	/** What can change from the month on screen: the line stops, keeps its amount later on, or belongs to another home. */
	private fromHere(menu: Menu, snapshot: Snapshot, line: Line, month: string, stopped: boolean): void {
		const item = (title: string, icon: string, change: (l: Line) => Line, done: string) =>
			menu.addItem((i) => i.setTitle(title).setIcon(icon).onClick(() => void this.plugin.changeFromHere(snapshot, line, change, `${line.label}: ${done}`)));
		const name = (m: string) => atLabel(m, this.plugin.locale);
		menu.addSeparator();
		if (line.stopped) item(stopped ? "Counts again" : `Does not stop from ${name(line.stopped)}`, "rotate-ccw", (l) => ({ ...l, stopped: l.stopped === line.stopped ? "" : l.stopped }), "counts again");
		if (month && !stopped) {
			const stop = (from: string) => (l: Line) => ({ ...l, stopped: from });
			if (line.stopped !== month) item(`Stops from ${name(month)}`, "circle-stop", stop(month), `stopped from ${name(month)}`);
			const next = nextMonth(month);
			if (line.stopped !== next) item(`Last payment in ${name(month)}`, "calendar-x", stop(next), `stopped from ${name(next)}`);
		}
		if (laterWith(snapshot, line, this.plugin.snapshots("budget")).some((s) => s.lines.some((l) => l.key === line.key && l.cents !== line.cents)))
			item(`Use ${this.plugin.money(line.cents)} in later projections`, "arrow-right-to-line", (l) => ({ ...l, cents: line.cents, interest: line.interest, repayment: line.repayment }), this.plugin.money(line.cents));
		const units = [...new Set(this.plugin.snapshots("budget").flatMap((s) => s.lines.filter((l) => l.category.toLowerCase() === line.category.toLowerCase()).map((l) => l.unit ?? "")).filter(Boolean))].filter((u) => u.toLowerCase() !== (line.unit ?? "").toLowerCase());
		if (units.length && units.length <= 6) {
			menu.addSeparator();
			for (const unit of units) item(`Belongs to ${unit}`, "house", (l) => ({ ...l, unit }), `belongs to ${unit}`);
		}
		menu.addSeparator();
	}
}

export class FinanceView extends ItemView {
	private cockpit: Cockpit;

	constructor(
		leaf: WorkspaceLeaf,
		plugin: MoneySnapshots,
	) {
		super(leaf);
		this.cockpit = new Cockpit(plugin, this.contentEl, () => this.app.workspace.requestSaveLayout());
	}

	getViewType(): string {
		return FINANCE_VIEW;
	}

	getDisplayText(): string {
		return "Money Snapshots";
	}

	getIcon(): string {
		return "wallet";
	}

	async onOpen(): Promise<void> {
		this.cockpit.start();
	}

	async onClose(): Promise<void> {
		this.cockpit.stop();
	}

	getState(): Record<string, unknown> {
		return { ...this.cockpit.state };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const raw = typeof state === "object" && state !== null ? (state as Record<string, unknown>) : {};
		const kind = parseKind(raw.kind);
		if (kind) this.cockpit.state.kind = kind;
		this.cockpit.state.month = typeof raw.month === "string" && isMonth(raw.month) ? raw.month : null;
		if (typeof raw.overview === "boolean") this.cockpit.state.overview = raw.overview;
		if (raw.nav !== undefined) this.cockpit.state.nav = parseNav(raw.nav);
		if (raw.screen === "dashboard" || raw.screen === "snapshots") this.cockpit.state.screen = raw.screen;
		if (typeof raw.position === "string") this.cockpit.state.position = raw.position;
		if (typeof raw.bank === "boolean") this.cockpit.state.bank = raw.bank;
		if (typeof raw.bankMonth === "string") this.cockpit.state.bankMonth = raw.bankMonth;
		if (typeof raw.extra === "object" && raw.extra !== null) {
			const extra = raw.extra as Record<string, unknown>;
			for (const k of ["budget", "balance"] as Kind[]) {
				const paths = extra[k];
				if (Array.isArray(paths)) this.cockpit.state.extra[k] = paths.filter((p): p is string => typeof p === "string");
			}
		}
		if (typeof raw.selected === "object" && raw.selected !== null) {
			const selected = raw.selected as Record<string, unknown>;
			for (const k of ["budget", "balance"] as Kind[]) {
				const path = selected[k];
				if (typeof path === "string") this.cockpit.state.selected[k] = path;
			}
		}
		this.cockpit.render();
		await super.setState(state, result);
	}
}
