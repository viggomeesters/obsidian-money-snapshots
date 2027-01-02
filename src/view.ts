import { ItemView, Menu, Notice, setIcon, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { categoryColour, legend, lineChart, stackedBars, tipRow, type Bar, type LinePoint } from "./charts.ts";
import { LineModal, NewSnapshotModal } from "./modals.ts";
import {
	atLabel,
	balanceTotals,
	budgetFor,
	budgetSeries,
	byCategory,
	byUnit,
	categoryOrder,
	averaged,
	compareRows,
	currentOf,
	dateKey,
	diffLines,
	effectiveBudget,
	isMonth,
	KIND_INFO,
	lastDay,
	lineTitle,
	shortName,
	hasStopped,
	laterWith,
	linesIn,
	overMonths,
	linesOf,
	comparedWith,
	takesPart,
	withMonth,
	forecastsOf,
	nextMonth,
	parseKind,
	positionTrends,
	previousOf,
	priorLines,
	netWorthEstimate,
	timeline,
	roleOf,
	stepOf,
	shiftMonth,
	shortMonth,
	type CompareRow,
	type Kind,
	type Line,
	type PositionTrend,
	type PositionType,
	type Role,
	type Snapshot,
	type Step,
	yearStart,
} from "./model.ts";
import { budgetActual, checksPass, leftIn, overForecast, resultFrom, resultOf, type BankMonth, type BudgetActual, type CategoryRow } from "./bank.ts";
import { effectsOf, flowOf, hasMore, monthFlow, oneOffsOf, type Effect, type Flow } from "./flows.ts";
import { bankOf, resultIn, yearBar, yearsShown } from "./year.ts";
import { canCheck, checkMonth, type CheckRow, type MonthCheck } from "./reconcile.ts";
import { capital, chip, iconButton, screenHead, stepper, switcher, type Choice } from "./head.ts";
import { homesOf, inOrder, rowsInOrder } from "./order.ts";
import { HistoryModal } from "./history-modal.ts";
import { lineFacts, payment, tag } from "./labels.ts";
import { isMoved, isSpread, linesBy, paymentFor, sharesBy, type Perspective } from "./covers.ts";
import { HOME, Overview, parseNav, type Nav } from "./overview.ts";
import { bankFolder } from "./config.ts";
import type MoneySnapshots from "./main.ts";

export const FINANCE_VIEW = "money-snapshots-cockpit";

type Screen = "dashboard" | "snapshots";

/** The screens of a tab, the first one it opens on. */
const SCREENS: Record<Kind, Choice<Screen>[]> = {
	budget: [
		{ id: "snapshots", label: "Month", icon: "calendar" },
		{ id: "dashboard", label: "Trends", icon: "chart-column" },
	],
	balance: [
		{ id: "dashboard", label: "Dashboard", icon: "chart-column" },
		{ id: "snapshots", label: "Snapshots", icon: "list" },
	],
};

const ROLE_LABEL: Record<Role, string> = { income: "Income", expense: "Fixed costs", savings: "Savings", living: "Living budget" };
const TYPE_LABEL: Record<PositionType, string> = { asset: "Assets", debt: "Debts" };

const PERSPECTIVES: (Choice<Perspective> & { hint: string })[] = [
	{ id: "liquidity", label: "As paid", hint: "Every amount in the month it is really paid" },
	{ id: "costs", label: "Spread out", hint: "A yearly bill counts a little every month" },
	{ id: "basic", label: "Usual month", hint: "Spread out, and without one-offs" },
];

/** Where a line that is for other months is paid. */
interface Paid {
	snapshot: Snapshot;
	paidIn: string;
	/** True when that payment is switched off. */
	off: boolean;
	/** What the check box switches; null when one payment is for several months. */
	check: { snapshot: Snapshot; month: string } | null;
}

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
	/** True while the actuals of the month are open instead of a forecast. */
	actual: boolean;
	/** How the months are looked at: by what the bank pays in them, by what is for them, or by the usual month. */
	perspective: Perspective;
}

const OVERVIEW_TAB = { label: "Overview", icon: "layout-grid" };
/** The label of the bank tab. */
const BANK_TAB = { label: "Bank", icon: "arrow-left-right" };
/** What is checked in a bank month, as a sentence for each outcome. */
const CHECKS: { field: "classified" | "balanced" | "netWorth"; pass: string; fail: string; unknown: string }[] = [
	{ field: "classified", pass: "Every line has a category", fail: "Some lines have no category", unknown: "Not checked whether every line has a category" },
	{ field: "balanced", pass: "The lines add up to the accounts", fail: "The lines do not add up to the accounts", unknown: "Not checked whether the lines add up to the accounts" },
	{ field: "netWorth", pass: "Net worth agrees with the snapshots", fail: "Net worth does not agree with the snapshots", unknown: "Not checked whether net worth agrees with the snapshots" },
];

/** Where a snapshot is listed: in the course of time, among the what-ifs or among the incomplete ones. */
type Shelf = "timeline" | "scenario" | "partial";
const SHELF_LABEL: Record<Shelf, string> = { timeline: "Timeline", scenario: "Scenarios", partial: "Incomplete" };
const shelfOf = (snapshot: Snapshot): Shelf => (snapshot.status === "scenario" ? "scenario" : snapshot.partial ? "partial" : "timeline");

/** Whether more of something is good, bad or neither. */
type Sense = "up" | "down" | null;

/** The totals of a month that open their calculation. */
type Total = "afterFixed" | "income" | "fixed" | "living" | "later" | "saving" | "out" | "free";
const TOTAL_LABEL: Record<Total, string> = { afterFixed: "Left after fixed costs", income: "Comes in", fixed: "Fixed costs", living: "Living", later: "Extras", saving: "Savings", out: "Goes out", free: "Left over" };
const TOTAL_SENSE: Record<Total, Sense> = { afterFixed: "up", income: "up", fixed: "down", living: null, later: null, saving: "up", out: "down", free: "up" };
const STEP_LABEL: Record<Step, string> = { income: "Comes in", fixed: "Fixed costs", living: "Living", later: "Extras", saving: "Savings", reserve: "Set aside" };

/** Draws the cockpit into `root` and redraws it when a snapshot changes. */
export class Cockpit {
	state: State = { overview: true, nav: HOME, kind: "budget", screen: "snapshots", selected: {}, extra: {}, position: null, bank: false, bankMonth: null, month: null, actual: false, perspective: "liquidity" };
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

	/** The screen that is open; a month or a snapshot on it is the same screen. */
	private get place(): string {
		const { overview, bank, kind, screen } = this.state;
		return overview ? "overview" : bank ? "bank" : `${kind} ${screen}`;
	}

	private set(change: Partial<State>): void {
		const place = this.place;
		// What really happened is about the bank; whatever leads away from it, the months are looked at as before.
		if (this.state.actual && change.actual === false && !change.perspective) change = { ...change, perspective: this.before ?? this.state.perspective };
		if (change.actual === false) this.before = null;
		Object.assign(this.state, change);
		this.render();
		// Another screen starts at its top, not where the last one was left.
		if (this.place !== place) this.root.scrollTop = 0;
		this.saveLayout();
	}

	/** A tab on its own first screen, or as it was left when it is the last one used. */
	private openTab(kind: Kind, screen?: Screen): void {
		this.set({ kind, overview: false, bank: false, ...(screen ? { screen } : kind === this.state.kind ? {} : { screen: SCREENS[kind][0].id }) });
	}

	private select(snapshot: Snapshot, month: string | null = snapshot.at || null): void {
		this.set({ kind: snapshot.kind, overview: false, bank: false, screen: "snapshots", selected: { ...this.state.selected, [snapshot.kind]: snapshot.path }, ...(snapshot.kind === "budget" ? { month, actual: false } : {}) });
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

	render(): void {
		const root = this.root;
		const held = this.heldButton();
		const hold = root.querySelector<HTMLElement>("[data-hold]:focus")?.dataset.hold ?? null;
		const onTitle = root.querySelector(".fm-over-title:focus") !== null;
		const scroll = root.scrollTop;
		root.empty();
		root.addClass("fm-cockpit");
		this.header(root);
		const body = root.createDiv({ cls: "fm-body" });
		const snapshots = this.plugin.snapshots(this.state.kind);
		if (!this.plugin.ready) body.createDiv({ cls: "fm-empty", text: "Reading your snapshots…" });
		else if (this.state.overview) new Overview(this.plugin.app, this.plugin, this.state.nav, (nav) => this.go(nav), (kind, screen) => this.openTab(kind, screen), (month, lens) => this.openMonth(month, false, lens)).render(body);
		else if (this.state.bank) this.bankScreen(body, this.plugin.bankMonths());
		// Balance notes alone are enough for the assets and debts dashboard: it shows them per position.
		else if (!snapshots.length && !(this.state.kind === "budget" && this.plugin.bankMonths().length) && !(this.state.kind === "balance" && this.state.screen === "dashboard" && this.plugin.series().length)) this.empty(body);
		else if (this.state.kind === "budget" && this.state.screen === "snapshots") this.monthScreen(body, snapshots);
		else if (this.state.screen === "snapshots") this.snapshotScreen(body, snapshots);
		else if (this.state.kind === "budget") this.budgetDashboard(body, snapshots);
		else this.balanceDashboard(body, snapshots);
		root.scrollTop = scroll;
		if (held !== null || onTitle) {
			// The same button, or the title when it is gone: a keyboard never starts over at the top of the app.
			const same = [...root.querySelectorAll<HTMLButtonElement>(".fm-overview button")].find((b) => nameOf(b) === held && !b.disabled);
			(same ?? root.querySelector<HTMLElement>(".fm-over-title"))?.focus({ preventScroll: true });
		}
		if (hold !== null) {
			// At the first or last one its button is off: the title takes over.
			const same = [...root.querySelectorAll<HTMLElement>("[data-hold]")].find((el) => el.dataset.hold === hold && !((el as HTMLButtonElement).disabled));
			(same ?? root.querySelector<HTMLElement>(".fm-title"))?.focus({ preventScroll: true });
		}
	}

	// --- Header ---

	private header(root: HTMLElement): void {
		const header = root.createDiv({ cls: "fm-header" });
		const tabs = header.createDiv({ cls: "fm-tabs", attr: { role: "tablist" } });
		const overview = tabs.createEl("button", { cls: ["fm-tab", this.state.overview ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(this.state.overview), "aria-label": OVERVIEW_TAB.label, type: "button" } });
		setIcon(overview.createSpan({ cls: "fm-tab-icon" }), OVERVIEW_TAB.icon);
		overview.createSpan({ text: OVERVIEW_TAB.label });
		// The tab always opens at its start; the back button returns to a place further in.
		overview.addEventListener("click", () => (this.state.overview ? this.go(HOME) : this.set({ overview: true, nav: HOME })));
		for (const kind of ["budget", "balance"] as Kind[]) {
			const info = KIND_INFO[kind];
			const active = !this.state.overview && !this.state.bank && kind === this.state.kind;
			const tab = tabs.createEl("button", { cls: ["fm-tab", active ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(active), "aria-label": info.label, type: "button" } });
			setIcon(tab.createSpan({ cls: "fm-tab-icon" }), info.icon);
			tab.createSpan({ text: info.label });
			tab.addEventListener("click", () => this.openTab(kind));
		}
		const bankOpen = this.state.bank && !this.state.overview;
		const bankTab = tabs.createEl("button", { cls: ["fm-tab", bankOpen ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(bankOpen), "aria-label": BANK_TAB.label, type: "button" } });
		setIcon(bankTab.createSpan({ cls: "fm-tab-icon" }), BANK_TAB.icon);
		bankTab.createSpan({ text: BANK_TAB.label });
		bankTab.addEventListener("click", () => this.set({ overview: false, bank: true }));
		// The bank months are written by another tool: no screens and no new snapshot here.
		if (this.state.overview || this.state.bank) return;
		switcher(header, "Screen", SCREENS[this.state.kind], this.state.screen, (screen) => this.set({ screen }));
	}

	/** The button for a new forecast or snapshot, among the tools of a screen. */
	private addButton(tools: HTMLElement): void {
		const budget = this.state.kind === "budget";
		chip(tools, budget ? "New forecast" : "New snapshot", "plus", () => {
			const all = this.plugin.snapshots(this.state.kind);
			this.newSnapshot(budget ? (timeline(all).pop() ?? null) : this.selected(all));
		});
	}

	private newSnapshot(from: Snapshot | null, at?: string, scenario = false): void {
		const kind = this.state.kind;
		new NewSnapshotModal(this.plugin.app, this.plugin, kind, from, false, (path) => this.set({ screen: "snapshots", month: null, actual: false, selected: { ...this.state.selected, [kind]: path } }), at, scenario).open();
	}


	private empty(body: HTMLElement): void {
		const el = body.createDiv({ cls: "fm-empty" });
		const budget = this.state.kind === "budget";
		el.createDiv({ cls: "fm-empty-title", text: budget ? "No forecast yet" : "No assets and debts snapshot yet" });
		el.createDiv({
			text: budget
				? "Everything here lands on a month. Start with a forecast: income, fixed costs, savings and what is left for living. Add scenarios next to it, and compare it with the bank once the month is closed."
				: "A snapshot is what you own and owe on one day: savings, investments, your home, a mortgage, a loan. Make one now and another in a few months to see the trend.",
		});
		const button = el.createEl("button", { cls: "mod-cta", text: budget ? "Create the first forecast" : "Create the first snapshot", attr: { type: "button" } });
		button.addEventListener("click", () => this.newSnapshot(null));
	}

	// --- Shared pieces ---

	/** The homes in the order of the timeline, so every month shows them alike. */
	private get homes(): string[] {
		return homesOf(timeline(this.plugin.snapshots("budget")).flatMap((s) => s.lines));
	}

	private section(parent: HTMLElement, title: string, hint?: string): HTMLElement {
		const section = parent.createDiv({ cls: "fm-section" });
		const head = section.createDiv({ cls: "fm-section-head" });
		head.createEl("h3", { text: title });
		if (hint) head.createSpan({ cls: "fm-muted", text: hint });
		return section;
	}

	/** A total; with `run` it is a button that opens its calculation. */
	private card(parent: HTMLElement, label: string, cents: number, delta: number | null, sense: Sense, sub?: string, run?: { open: boolean; click: () => void }, note?: string): void {
		const card = run
			? parent.createEl("button", { cls: ["fm-card", run.open ? "is-open" : ""], attr: { type: "button", "aria-expanded": String(run.open), "data-hold": `card ${label}` } })
			: parent.createDiv({ cls: "fm-card" });
		const head = card.createSpan({ cls: "fm-card-label" });
		head.createSpan({ text: label });
		if (run) {
			setIcon(head.createSpan({ cls: "fm-card-open", attr: { "aria-hidden": "true" } }), run.open ? "chevron-up" : "chevron-down");
			card.addEventListener("click", run.click);
		}
		card.createSpan({ cls: ["fm-card-value", cents < 0 ? "fm-negative" : ""], text: this.plugin.money(cents) });
		const under = delta !== null || sub ? card.createSpan({ cls: "fm-card-delta" }) : null;
		if (under && delta) this.deltaEl(under, delta, sense);
		else if (under && delta === 0) under.createSpan({ cls: "fm-muted", text: "No change" });
		if (under && sub) under.createSpan({ cls: "fm-card-sub fm-muted", text: sub });
		if (note) card.createSpan({ cls: "fm-card-note", text: note });
	}

	/** The total whose calculation is open. */
	private calculation: Total | null = null;
	/** The categories whose stopped lines are shown. */
	private readonly showStopped = new Set<string>();

	/** How a total of the month comes about, in outline: what comes in, what goes out per category and home, and the result. */
	private receipt(parent: HTMLElement, total: Total, now: Effect[], earlier: Effect[] | null, versus: string): void {
		const rules = this.plugin.settings.categories;
		type Part = { id: string; label: string; cents: number; sign: 1 | -1; colour?: string; once?: number };
		const perLine = (effects: Effect[], step: Step, sign: 1 | -1): Part[] =>
			effects.filter((e) => e.step === step && e.cash).sort((a, b) => b.cash - a.cash).map((e) => ({ id: e.line.key, label: lineTitle(e.line), cents: e.cash, sign }));
		const perCategory = (effects: Effect[], step: Step, sign: 1 | -1): Part[] => {
			const lines = effects.filter((e) => e.step === step && !e.line.once).map((e) => e.line);
			const once = effects.reduce((t, e) => (e.step === step && e.line.once ? t + e.cash : t), 0);
			const parts = byCategory(lines, categoryOrder(lines.map((l) => l.category), rules)).flatMap((g) => {
				const colour = step === "fixed" ? this.categoryColour(g.category) : undefined;
				const units = step === "income" ? [{ unit: "", lines: g.lines }] : byUnit(g.lines, this.homes);
				const named = units.filter((u) => u.unit).length;
				return units.map((u) => ({ id: `${g.category}|${u.unit}`.toLowerCase(), label: named && (u.unit || units.length > 1) ? `${g.category} · ${u.unit || "other"}` : g.category || "No category", cents: u.lines.reduce((t, l) => t + l.cents, 0), sign, colour }));
			});
			// As on the lines below: one-offs stand apart.
			return once ? [...parts, { id: `one-off ${step}`, label: "One-off", cents: once, sign }] : parts;
		};
		const whole = (effects: Effect[], step: Step, sign: 1 | -1): Part[] => {
			const sum = (list: Effect[]) => list.reduce((t, e) => (e.step === step ? t + e.cash : t), 0);
			const cents = sum(effects);
			// The same amount as on its card, one-offs included.
			return cents ? [{ id: step, label: STEP_LABEL[step], cents, sign, once: sum(effects.filter((e) => e.line.once)) }] : [];
		};
		const partsOf = (effects: Effect[]): Part[] => {
			switch (total) {
				case "afterFixed":
					return [...perCategory(effects, "income", 1), ...perCategory(effects, "fixed", -1)];
				case "income":
					return perLine(effects, "income", 1);
				case "fixed":
					return perCategory(effects, "fixed", 1);
				case "out":
					return (["fixed", "living", "later", "saving"] as Step[]).flatMap((s) => whole(effects, s, 1));
				case "free":
					return [...whole(effects, "income", 1), ...(["fixed", "living", "later", "saving"] as Step[]).flatMap((s) => whole(effects, s, -1))];
				default:
					return perLine(effects, total, 1);
			}
		};
		const parts = partsOf(now).filter((p) => p.cents);
		const before = earlier ? new Map(partsOf(earlier).map((p) => [p.id, p])) : null;
		// What only the other month had is part of the difference too.
		if (before) for (const [id, p] of before) if (p.cents && !parts.some((n) => n.id === id)) parts.push({ ...p, cents: 0, once: 0 });
		parts.sort((a, b) => b.sign - a.sign);
		const box = parent.createDiv({ cls: "fm-receipt" });
		const line = (label: string, cents: number, was: number | null, sense: Sense, cls: string, colour?: string, once?: number) => {
			const row = box.createDiv({ cls: ["fm-receipt-row", cls] });
			const name = row.createSpan({ cls: "fm-receipt-name" });
			if (colour) name.createSpan({ cls: ["fm-swatch", colour] });
			name.createSpan({ text: label });
			if (once) name.createSpan({ cls: "fm-muted", text: `of which ${this.plugin.money(once)} one-off` });
			const delta = row.createSpan({ cls: "fm-receipt-delta" });
			if (was !== null && was !== cents) this.deltaEl(delta, cents - was, sense);
			row.createSpan({ cls: ["fm-num", cls === "is-total" && cents < 0 ? "fm-negative" : ""], text: cls === "is-minus" ? `− ${this.plugin.money(cents)}` : this.plugin.money(cents) });
		};
		if (before) box.createDiv({ cls: "fm-receipt-versus fm-muted", text: `vs ${versus}` });
		const mixed = parts.some((p) => p.sign < 0);
		const sum = (list: Part[]) => list.reduce((t, p) => t + p.sign * p.cents, 0);
		const isFixed = (p: Part) => p.id === "income" || p.id === "fixed";
		for (const p of parts) {
			line(p.label, p.cents, before ? (before.get(p.id)?.cents ?? 0) : null, mixed ? (p.sign > 0 ? "up" : "down") : TOTAL_SENSE[total], p.sign < 0 ? "is-minus" : "", p.colour, p.once);
			// On the way down it passes what is left after fixed costs.
			if (total === "free" && p.id === "fixed" && !isFixed(parts[parts.length - 1])) line(TOTAL_LABEL.afterFixed, sum(parts.filter(isFixed)), before ? sum([...before.values()].filter(isFixed)) : null, "up", "is-sub");
		}
		line(TOTAL_LABEL[total], sum(parts), before ? sum([...before.values()]) : null, TOTAL_SENSE[total], "is-total");
	}

	/** The amounts of a month as in a cash book: what comes in, what goes out and what is left, and below it what goes out in parts when there is more than fixed costs. With `clickable` each opens its calculation; `without` is the month without its one-offs. */
	private flowCards(parent: HTMLElement, t: Flow, old: Flow | null, versus?: string, clickable = false, without?: Flow): void {
		const more = hasMore(t);
		const main = parent.createDiv({ cls: "fm-cards is-main" });
		const card = (total: Total, cards = main) =>
			this.card(cards, TOTAL_LABEL[total], t[total], old ? t[total] - old[total] : null, TOTAL_SENSE[total], total === "income" ? versus : undefined, clickable ? { open: this.calculation === total, click: () => {
				this.calculation = this.calculation === total ? null : total;
				this.render();
			} } : undefined, without && (total === "afterFixed" || total === "free") && without[total] !== t[total] ? `${this.plugin.money(without[total])} without one-offs` : undefined);
		card("income");
		card(more ? "out" : "fixed");
		card(more ? "free" : "afterFixed");
		if (!more) return;
		const parts = parent.createDiv({ cls: "fm-cards is-parts" });
		card("fixed", parts);
		card("afterFixed", parts);
		for (const total of ["living", "later", "saving"] as const) if (t[total]) card(total, parts);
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
		if (snapshot.status === "projection") parent.createSpan({ cls: "fm-badge", text: snapshot.kind === "budget" ? "Forecast" : "Projection" });
		if (snapshot.status === "scenario") parent.createSpan({ cls: "fm-badge", text: "Scenario" });
		if (snapshot.partial) parent.createSpan({ cls: "fm-badge", text: "Incomplete" });
	}

	/** ` · projection`, ` · scenario`, ` · incomplete` behind a time. */
	private marks(snapshot: Snapshot): string {
		return `${snapshot.status === "actual" ? "" : ` · ${snapshot.kind === "budget" && snapshot.status === "projection" ? "forecast" : snapshot.status}`}${snapshot.partial ? " · incomplete" : ""}`;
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

	private categoryColour(category: string): string {
		return categoryColour(category, this.plugin.settings.categories);
	}

	// --- Budget dashboard ---

	private budgetDashboard(body: HTMLElement, all: Snapshot[]): void {
		const rules = this.plugin.settings.categories;
		const snapshots = timeline(all);
		if (!all.length) return this.empty(body);
		if (!snapshots.length) {
			this.addButton(screenHead(body, "Trends").tools);
			this.noTimeline(body);
			this.compare(body, snapshots, all);
			return;
		}
		const month = dateKey(new Date()).slice(0, 7);
		const now = effectiveBudget(snapshots, month) ?? snapshots[0];
		const before = previousOf(now, snapshots);
		const lines = linesIn(now, month > now.at ? month : now.at);
		const totals = flowOf(effectsOf(lines, rules));
		const old = before ? flowOf(effectsOf(averaged(priorLines(before, now)), rules)) : null;
		// The cards show this month; the change next to them is per month, so a yearly bill that falls now is none.
		if (old) {
			const usual = flowOf(effectsOf(averaged(lines), rules));
			for (const key of Object.keys(old) as (keyof Flow)[]) old[key] += totals[key] - usual[key];
		}

		const top = screenHead(body, "Trends", this.nameAndTime(now, `from ${atLabel(now.at, this.plugin.locale)}`));
		this.badge(top.line, now);
		this.addButton(top.tools);
		const head = this.section(body, now.at <= month ? "This month" : "Coming up");
		this.flowCards(head, totals, old, before ? `with bills spread out, vs ${before.name}` : undefined);

		const series = budgetSeries(snapshots, month);
		if (series.length > 1) {
			const section = this.section(body, "Where the money goes", "Per month");
			const spending = (lines: Line[]) => lines.filter((l) => ["fixed", "living", "later", "saving"].includes(stepOf(l, rules)));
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
				const t = flowOf(effectsOf(counted, rules));
				const groups = byCategory(spending(counted), order);
				return {
					tick: afterGap || index % every === 0 ? shortMonth(point.month, afterGap || index === 0 || every >= 6 || point.month.endsWith("-01"), this.plugin.locale) : "",
					marker: t.income,
					light: snapshot.status === "projection",
					segments: groups.map((g) => ({ label: g.category, cents: g.cents, colour: this.categoryColour(g.category) })),
					tip: (el) => {
						el.createDiv({ cls: "fm-tip-title", text: atLabel(point.month, this.plugin.locale) });
						el.createDiv({ cls: "fm-muted", text: `${snapshot.name}${snapshot.status === "projection" ? " · forecast" : ""}` });
						tipRow(el, "Income", this.plugin.money(t.income), "fm-c-income is-line");
						for (const g of [...groups].reverse()) tipRow(el, g.category, this.plugin.money(g.cents), this.categoryColour(g.category));
						tipRow(el, "Goes out", this.plugin.money(t.out), "is-line");
						tipRow(el, "Left over", this.plugin.money(t.free));
					},
				};
			});
			stackedBars(section, bars, (cents) => this.plugin.money(cents, true), "What goes out per month by category, with the income as a line");
			legend(section, [
				...order.map((c) => ({ label: c, colour: this.categoryColour(c) })),
				{ label: "Income", colour: "fm-c-income", shape: "line" as const },
				...(series.some((p) => p.snapshot?.status === "projection") ? [{ label: "Forecast", colour: "fm-c-other", shape: "light" as const }] : []),
			]);
		}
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
		const top = screenHead(body, month.period ? capital(this.monthLabel(month)) : month.name, month.complete ? "What the bank says" : "The exports do not cover the whole month yet");
		if (!month.complete) top.line.createSpan({ cls: "fm-badge is-warning", text: "Incomplete" });
		this.monthSelect(top.tools, months, month);
		const at = months.indexOf(month);
		const step = (to: BankMonth | undefined) => (to ? () => this.set({ bankMonth: to.path }) : null);
		stepper(top.tools, "month", step(months[at - 1]), step(months[at + 1]));
		if (month.period) chip(top.tools, "Next to the forecast", "calendar", () => this.openMonth(month.period, true));
		iconButton(top.tools, "Open note", "file-text", () => void this.plugin.openNote(month.path));

		const head = body.createDiv({ cls: "fm-section" });
		const checks = head.createDiv({ cls: "fm-checks", attr: { role: "list", "aria-label": "Checks" } });
		for (const check of CHECKS) {
			const value = this.checksOf(month)[check.field];
			const item = checks.createDiv({ cls: ["fm-check", value === true ? "is-good" : value === false ? "is-bad" : ""], attr: { role: "listitem" } });
			setIcon(item.createSpan({ cls: "fm-check-icon", attr: { "aria-hidden": "true" } }), value === true ? "circle-check" : value === false ? "circle-x" : "circle-help");
			item.createSpan({ text: value === true ? check.pass : value === false ? check.fail : check.unknown });
		}

		// Compared with the latest month before it that has a period of its own.
		const before = [...months].reverse().find((m) => m.period && month.period && m.period < month.period) ?? null;
		const delta = (now: number | null, was: number | null | undefined) => (now !== null && was !== null && was !== undefined ? now - was : null);
		const cards = head.createDiv({ cls: "fm-cards" });
		const versus = before ? `Compared with ${this.monthLabel(before)}` : undefined;
		const card = (label: string, cents: number | null, was: number | null | undefined, sense: Sense, sub?: string) => {
			if (cents !== null) this.card(cards, label, cents, delta(cents, was), sense, sub);
		};
		card("Came in", month.inflow, before?.inflow, "up", versus);
		card("Went out", month.spent, before?.spent, "down");
		const left = leftIn(month);
		card("Left over", left, before ? leftIn(before) : null, "up", month.netChange === null || month.netChange === left ? "The change on all accounts together" : `All accounts together changed by ${this.plugin.money(month.netChange)}`);
		card("Net worth change", month.netWorthChange, before?.netWorthChange, "up");
		card("Saved and repaid", month.paidIntoPositions, before?.paidIntoPositions, "up");
		card("Interest", month.interest, before?.interest, null);

		if (month.problems.length) {
			const problems = head.createDiv({ cls: "fm-problems" });
			for (const problem of month.problems) problems.createDiv({ text: problem });
		}

		if (month.accounts.length) {
			const section = this.section(body, "Per account");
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

		this.addsUp(body, month);
		this.bankTrend(body, months);
		this.monthList(body, months, month);
	}

	/** Inflow and spending per month; an incomplete month is an open dot. */
	private bankTrend(body: HTMLElement, months: BankMonth[]): void {
		// Only months with both totals; one period counts once (the last note of it).
		const byPeriod = new Map(months.filter((m) => m.period && m.inflow !== null && m.spent !== null).map((m) => [m.period, m]));
		const dated = [...byPeriod.values()];
		if (dated.length < 2) return;
		const section = this.section(body, "Inflow and spending");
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
				tipRow(el, "Came in", m.inflow === null ? "–" : this.plugin.money(m.inflow), "fm-c-income");
				tipRow(el, "Went out", m.spent === null ? "–" : this.plugin.money(m.spent), "fm-c1");
				const left = leftIn(m);
				if (left !== null) tipRow(el, "Left over", this.plugin.money(left));
			},
		}));
		const lines = [
			{ label: "Came in", colour: "fm-c-income" },
			{ label: "Went out", colour: "fm-c1" },
		];
		lineChart(section, points, lines, (cents) => this.plugin.money(cents, true), "What came in and went out per bank month");
		legend(section, [...lines.map((l) => ({ ...l, shape: "line" as const })), ...(dated.some((m) => !m.complete) ? [{ label: "Open dot: incomplete", colour: "fm-c-other", shape: "light" as const }] : [])]);
	}

	/** Every bank month, newest first, with a total per year; a click shows the month at the top of this screen. */
	private monthList(body: HTMLElement, months: BankMonth[], shown: BankMonth): void {
		const section = this.section(body, "Months");
		const table = section.createDiv({ cls: "fm-table-wrap" }).createEl("table", { cls: "fm-table fm-bank-months" });
		const head = table.createEl("thead").createEl("tr");
		for (const [text, num] of [["Month", false], ["Came in", true], ["Went out", true], ["Left over", true], ["Checks", false]] as [string, boolean][]) head.createEl("th", { cls: num ? "fm-num" : "", text });
		const tbody = table.createEl("tbody");
		const money = (cents: number | null) => (cents === null ? "–" : this.plugin.money(cents));
		const latest = [...months].reverse();
		// Under the last month of a year stands what its months come to.
		const totalOf = (year: string) => {
			// Of two notes for one month the last one counts.
			const mine = [...new Map(months.filter((m) => m.period.slice(0, 4) === year).map((m) => [m.period, m])).values()];
			if (!year || mine.length < 2) return;
			const tr = tbody.createEl("tr", { cls: "fm-row-total" });
			const th = tr.createEl("th", { text: `Total ${year}`, attr: { scope: "row" } });
			const open = mine.filter((m) => !m.complete).length;
			if (mine.length < 12 || open) th.createSpan({ cls: "fm-muted", text: ` ${mine.length} months${open ? `, ${open} incomplete` : ""}` });
			for (const of of [(m: BankMonth) => m.inflow, (m: BankMonth) => m.spent, leftIn]) {
				const known = mine.flatMap((m) => of(m) ?? []);
				tr.createEl("td", { cls: "fm-num", text: money(known.length === mine.length ? known.reduce((t, c) => t + c, 0) : null) });
			}
			tr.createEl("td");
		};
		for (const [index, month] of latest.entries()) {
			const tr = tbody.createEl("tr", { cls: ["fm-row-month", month.path === shown.path ? "is-active" : ""] });
			const th = tr.createEl("th", { attr: { scope: "row" } });
			const link = th.createEl("button", { cls: "fm-link", text: this.monthLabel(month), attr: { type: "button", "aria-label": `Show ${this.monthLabel(month)}` } });
			if (!month.complete) th.createSpan({ cls: "fm-badge is-warning", text: "Incomplete" });
			tr.createEl("td", { cls: "fm-num", text: money(month.inflow) });
			tr.createEl("td", { cls: "fm-num", text: money(month.spent) });
			tr.createEl("td", { cls: "fm-num", text: money(leftIn(month)) });
			const told = this.checksOf(month);
			const pass = checksPass(told);
			const failed = CHECKS.filter((c) => told[c.field] === false).map((c) => c.fail);
			const td = tr.createEl("td");
			const mark = td.createSpan({ cls: ["fm-check-mark", pass ? "is-good" : failed.length ? "is-bad" : ""] });
			setIcon(mark, pass ? "circle-check" : failed.length ? "circle-x" : "circle-help");
			td.createSpan({ text: pass ? "All pass" : failed.length ? failed.join("; ") : "Unknown" });
			const show = () => {
				this.set({ bankMonth: month.path });
				this.root.scrollTop = 0;
				this.root.querySelector<HTMLElement>(".fm-title")?.focus({ preventScroll: true });
			};
			tr.addEventListener("click", show);
			link.addEventListener("click", (event) => {
				event.stopPropagation();
				show();
			});
			if (latest[index + 1]?.period.slice(0, 4) !== month.period.slice(0, 4)) totalOf(month.period.slice(0, 4));
		}
	}

	// --- Forecast and actual ---

	/** The month per category, and per key when a category is opened: forecast, actual and the difference. */
	private budgetActual(section: HTMLElement, result: BudgetActual): void {
		if (!result.rows.length) {
			section.createDiv({ cls: "fm-muted", text: "The bank month has no lines yet." });
			return;
		}
		const sense = (row: CategoryRow): Sense => (row.role === "income" || row.role === "savings" ? "up" : "down");
		const table = section.createDiv({ cls: "fm-table-wrap" }).createEl("table", { cls: "fm-table fm-budget-actual" });
		const head = table.createEl("thead").createEl("tr");
		head.createEl("th", { text: "" });
		for (const text of ["Forecast", "Actual", "Difference"]) head.createEl("th", { cls: ["fm-num", text === "Forecast" ? "fm-wide" : ""], text });
		// A narrow pane has no room for the forecast: it then stands under the actual.
		head.children[2].createSpan({ cls: "fm-narrow fm-muted", text: "of forecast" });
		const tbody = table.createEl("tbody");
		const values = (tr: HTMLElement, planned: number, actual: number, delta: number, way: Sense) => {
			tr.createEl("td", { cls: "fm-num fm-wide", text: this.plugin.money(planned) });
			tr.createEl("td", { cls: "fm-num", text: this.plugin.money(actual) }).createSpan({ cls: "fm-narrow fm-muted", text: `of ${this.plugin.money(planned)}` });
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
		total("Came in", result.rows.filter((r) => r.role === "income"), "up");
		total("Went out", result.rows.filter((r) => r.role !== "income"), "down");
		const sumOf = (field: "budget" | "actual") => result.rows.reduce((t, r) => t + (r.role === "income" ? r[field] : -r[field]), 0);
		const left = tbody.createEl("tr", { cls: "fm-row-total" });
		left.createEl("th", { text: "Left over", attr: { scope: "row" } });
		values(left, sumOf("budget"), sumOf("actual"), sumOf("actual") - sumOf("budget"), "up");
		for (const row of result.rows) {
			const id = `actual:${row.category.toLowerCase()}`;
			const open = this.open.has(id);
			const tr = tbody.createEl("tr", { cls: "fm-row-group" });
			const th = tr.createEl("th", { attr: { scope: "row" } });
			const toggle = th.createEl("button", { cls: "fm-toggle", attr: { type: "button", "aria-expanded": String(open) } });
			setIcon(toggle.createSpan({ cls: "fm-toggle-icon" }), open ? "chevron-down" : "chevron-right");
			if (row.role === "expense" || row.role === "savings") toggle.createSpan({ cls: ["fm-swatch", this.categoryColour(row.category)] });
			toggle.createSpan({ text: row.category || "No category" });
			toggle.createSpan({ cls: "fm-count", text: String(row.keys.reduce((n, k) => n + (k.key || !k.lines.length ? 1 : k.lines.length), 0)) });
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
			// Payments that name no budget line stand by themselves, and a budget without any payment of its own says what was planned: together they make the sum.
			const loose = row.keys.find((k) => !k.key && k.lines.length);
			const apart = (label: string, planned: number | null, actual: number | null) => {
				const line = tbody.createEl("tr", { cls: "fm-row-line" });
				line.createEl("th", { text: label, attr: { scope: "row" } });
				line.createEl("td", { cls: "fm-num fm-wide", text: planned === null ? "–" : this.plugin.money(planned) });
				line.createEl("td", { cls: "fm-num", text: actual === null ? "" : this.plugin.money(actual) }).createSpan({ cls: planned === null ? "fm-hidden" : "fm-narrow fm-muted", text: planned === null ? "" : `planned ${this.plugin.money(planned)}` });
				line.createEl("td", { cls: "fm-num" });
			};
			for (const key of row.keys) {
				if (key === loose) {
					for (const paid of key.lines) apart(paid.label, null, paid.cents);
					continue;
				}
				if (loose && !key.lines.length) {
					apart(key.label, key.budget, null);
					continue;
				}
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
			this.addButton(screenHead(body, KIND_INFO.balance.label).tools);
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
		const top = screenHead(body, KIND_INFO.balance.label, this.nameAndTime(now, atLabel(now.at, this.plugin.locale)));
		this.badge(top.line, now);
		this.addButton(top.tools);
		const cards = body.createDiv({ cls: "fm-cards" });
		this.card(cards, "Net worth", totals.net, old ? totals.net - old.net : null, "up", [before ? `vs ${before.name}` : "", this.overYear(now, snapshots)].filter(Boolean).join(" · "));
		this.card(cards, "Assets", totals.assets, old ? totals.assets - old.assets : null, "up");
		this.card(cards, "Debts", totals.debts, old ? totals.debts - old.debts : null, "down");

		const closed = this.plugin.bankMonths().filter(canCheck).pop();
		if (closed) this.addsUp(body, closed);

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

	/** What net worth did in the year of a snapshot, in words. */
	private overYear(snapshot: Snapshot, line: Snapshot[]): string {
		const start = yearStart(snapshot, line);
		return start ? `${this.plugin.delta(balanceTotals(snapshot.lines).net - balanceTotals(start.lines).net)} since ${atLabel(start.at, this.plugin.locale)}` : "";
	}

	// --- Estimate per month ---

	/** Net worth per month from every balance noted; only shown when there is more than the complete snapshots. */
	private estimate(body: HTMLElement, all: Snapshot[]): void {
		const series = this.plugin.series();
		if (!series.length && !all.some((s) => s.partial && s.status === "actual")) return;
		const months = netWorthEstimate(all, series);
		if (months.length < 3) return;
		const section = this.section(body, "Estimate per month", "From the last known balances");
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
		const section = this.section(body, "Per position");
		const chosen = trends.find((t) => t.key === this.state.position) ?? [...trends].sort((a, b) => b.points.length - a.points.length)[0];
		const whole = timeline(all).filter((s) => s.status === "actual");
		const latest = whole[whole.length - 1];
		const list = section.createDiv({ cls: "fm-positions", attr: { role: "tablist", "aria-label": "Position" } });
		for (const trend of trends) {
			const active = trend.key === chosen.key;
			const last = trend.points[trend.points.length - 1];
			const chip = list.createEl("button", { cls: ["fm-pick", active ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(active), type: "button" } });
			chip.createDiv({ cls: "fm-pick-name", text: trend.label });
			// Gone from the latest complete snapshot: its last balance is no part of the totals any more.
			const gone = latest && last.date < latest.at && !latest.lines.some((l) => l.key === trend.key) && whole.some((s) => s.lines.some((l) => l.key === trend.key));
			chip.createDiv({ cls: "fm-pick-sub", text: gone ? `${trend.type === "debt" ? "Paid off" : "Gone"}, was ${this.plugin.money(last.cents, true)}` : `${trend.type === "debt" ? "Debt" : "Asset"} · ${this.plugin.money(last.cents, true)}` });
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
		const section = this.section(body, "Side by side", [kind === "budget" ? "The first month of each, with yearly bills spread out" : "", line.length > COMPARE ? `latest ${COMPARE} of ${line.length}` : ""].filter(Boolean).join(" · ") || undefined);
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
		// What is set aside without being paid stands apart, so the categories add up to what goes out.
		const only = (unpaid: boolean) => rowsInOrder(compareRows(snapshots.map((s) => ({ ...s, lines: s.lines.filter((l) => (stepOf(l, rules) === "reserve") === unpaid) }))), snapshots, this.homes);
		const rows = kind === "budget" ? only(false) : compareRows(snapshots);
		if (kind === "budget") {
			const totals = snapshots.map((s) => flowOf(effectsOf(averaged(linesIn(s, s.at)), rules)));
			total("Comes in", totals.map((t) => t.income), "up");
			total("Fixed costs", totals.map((t) => t.fixed), "down");
			total("Left after fixed costs", totals.map((t) => t.afterFixed), "up");
			if (totals.some((t) => t.living)) total("Living", totals.map((t) => t.living), null);
			if (totals.some((t) => t.later)) total("Extras", totals.map((t) => t.later), null);
			if (totals.some((t) => t.saving)) total("Savings", totals.map((t) => t.saving), "up");
			if (totals.some(hasMore)) {
				total("Goes out", totals.map((t) => t.out), "down");
				total("Left over", totals.map((t) => t.free), "up");
			}
			const categories = categoryOrder(rows.map((r) => r.category), rules);
			if (rows.some((r) => !r.category)) categories.push("");
			for (const category of categories) {
				const role = roleOf(category, rules);
				const mine = rows.filter((r) => r.category.toLowerCase() === category.toLowerCase());
				group(`budget:${category.toLowerCase()}`, category || "No category", mine, role === "expense" ? "down" : role === "living" ? null : "up", role === "income" || role === "living" ? undefined : this.categoryColour(category));
			}
			const unpaid = only(true);
			if (unpaid.length) group("budget-unpaid", "Upkeep and depreciation, not paid", unpaid, "down");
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
		const section = this.section(body, "What changed");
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

	/** The snapshots of assets and debts, one at a time. */
	private snapshotScreen(body: HTMLElement, snapshots: Snapshot[]): void {
		const selected = this.selected(snapshots);
		if (!selected) return;
		const shelf = shelfOf(selected);
		const shelves = (["timeline", "scenario", "partial"] as Shelf[]).map((id) => ({ id, snapshots: snapshots.filter((s) => shelfOf(s) === id) })).filter((s) => s.snapshots.length);
		const about = shelf === "scenario" ? "A scenario. It does not count over time." : shelf === "partial" ? "Incomplete. It does not count in the totals over time." : "";
		const top = screenHead(body, selected.name, `${selected.at ? `Balances on ${atLabel(selected.at, this.plugin.locale)}` : "No date yet"}${about ? ` · ${about}` : ""}`);
		this.badge(top.line, selected);
		const open = (id: Shelf) => {
			const one = shelves.find((s) => s.id === id);
			if (one) this.select(id === "timeline" ? this.current(one.snapshots) : one.snapshots[one.snapshots.length - 1]);
		};
		if (shelves.length > 1) switcher(top.tools, "Kind of snapshot", shelves.map((s) => ({ id: s.id, label: SHELF_LABEL[s.id], count: s.snapshots.length })), shelf, open);
		this.addButton(top.tools);
		const actions = top.tools.createDiv({ cls: "fm-stepper" });
		this.picker(body, snapshots.filter((s) => shelfOf(s) === shelf), selected);
		this.snapshotPanel(body, actions, selected, snapshots, null, null);
	}

	// --- A month ---

	/** The month on screen: the chosen one, else that of the chosen forecast, else this month or the first one with a forecast. */
	private monthShown(snapshots: Snapshot[]): string {
		if (this.state.month) return this.state.month;
		const chosen = snapshots.find((s) => s.path === this.state.selected.budget);
		if (chosen?.at) return chosen.at;
		const today = dateKey(new Date()).slice(0, 7);
		const line = timeline(snapshots).filter((s) => s.at);
		return budgetFor(snapshots, today) || !line.length ? today : this.current(line).at;
	}

	/** The way of looking before the actuals were opened, to return to. */
	before: Perspective | null = null;

	private openMonth(month: string, actual = false, perspective = this.before ?? this.state.perspective): void {
		const { budget: _, ...selected } = this.state.selected;
		// What really happened is about the bank; back at the forecast it is looked at as before.
		this.before = actual ? perspective : null;
		this.set({ kind: "budget", overview: false, bank: false, screen: "snapshots", month, actual, selected, perspective: actual ? "liquidity" : perspective });
	}

	/** One month with everything that lands on it: the forecast, its scenarios and what the bank says. */
	private monthScreen(body: HTMLElement, snapshots: Snapshot[]): void {
		const rules = this.plugin.settings.categories;
		const month = this.monthShown(snapshots);
		const chosen = snapshots.find((s) => s.path === this.state.selected.budget) ?? null;
		const perspective = this.state.perspective;
		const name = atLabel(month, this.plugin.locale);
		const head = screenHead(body, capital(name), PERSPECTIVES.find((p) => p.id === perspective)?.hint);
		switcher(head.tools, "Perspective", PERSPECTIVES, perspective, (id) => {
			this.before = null;
			this.set({ perspective: id, ...(id === "liquidity" ? {} : { actual: false }) });
		});
		const go = (to: string) => this.openMonth(to, this.state.actual && bankOf(this.plugin, to) !== null);
		const { first, last } = yearsShown(this.plugin);
		const near = (by: number) => {
			const to = shiftMonth(month, by);
			return to.slice(0, 4) < first || to.slice(0, 4) > last ? null : () => go(to);
		};
		stepper(head.tools, "month", near(-1), near(1));
		this.addButton(head.tools);
		yearBar(body, this.plugin, month.slice(0, 4), month, go, (year) => this.openMonth(`${year}${month.slice(4)}`), perspective);

		const { counts, others } = forecastsOf(snapshots, month);
		const bank = bankOf(this.plugin, month);
		const result = bank ? resultIn(this.plugin, bank, snapshots) : null;
		const loose = chosen && !chosen.at ? chosen : null;
		const shown = loose ?? (chosen && (chosen.path === counts?.path || others.includes(chosen)) ? chosen : (counts ?? others[0] ?? null));
		const onActual = this.state.actual && !loose;
		const left = (s: Snapshot) => flowOf(effectsOf(linesBy(perspective, snapshots, month, s), rules)).afterFixed;
		const base = counts ? left(counts) : null;

		const top = body.createDiv({ cls: "fm-variant-bar" });
		const row = top.createDiv({ cls: "fm-variants", attr: { role: "group", "aria-label": "Forecast, actual and scenarios" } });
		const actions = top.createDiv({ cls: "fm-tools" });
		const tile = (label: string, title: string, cents: number | null, delta: number | null, note: string, active: boolean, cls: string, run: () => void) => {
			const el = row.createEl("button", { cls: ["fm-variant", cls, active ? "is-active" : ""], attr: { type: "button", "aria-pressed": String(active), "data-hold": `tile ${label} ${title}` } });
			el.createSpan({ cls: "fm-variant-kind", text: label });
			el.createSpan({ cls: ["fm-variant-value", cents !== null && cents < 0 ? "fm-negative" : ""], text: cents === null ? "–" : this.plugin.money(cents) });
			if (title) el.createSpan({ cls: "fm-variant-name", text: title });
			if (delta) this.deltaEl(el.createSpan({ cls: "fm-variant-note" }), delta, "up");
			if (note) el.createSpan({ cls: "fm-variant-note fm-muted", text: note });
			el.addEventListener("click", run);
		};
		const show = (s: Snapshot) => {
			const before = this.before ?? perspective;
			this.before = null;
			this.set({ month, actual: false, perspective: before, selected: { ...this.state.selected, budget: s.path } });
		};
		if (counts) tile(this.kindOf(counts, month), counts.at === month ? "" : `From ${atLabel(counts.at, this.plugin.locale)}`, left(counts), null, "", !onActual && shown?.path === counts.path, "", () => show(counts));
		const passed = month < dateKey(new Date()).slice(0, 7);
		// By costs the actual is no match for the forecast, but it has to be found there: a click shows it as cash flow.
		const cash = perspective === "liquidity";
		if (bank || (cash && (passed || onActual))) tile("Actual", "", result?.afterFixed ?? null, cash && result && result.afterFixed !== null && base !== null && bank?.complete ? result.afterFixed - base : null, !bank ? "No bank export" : !bank.complete ? "Month not complete" : cash ? "" : "As paid", onActual, bank ? "is-actual" : "is-actual is-none", () => this.openMonth(month, true));
		const add = () => this.newSnapshot(counts ? (shown && !loose ? shown : counts) : (shown ?? this.latest(snapshots, month)), month, counts !== null);
		if (!counts && !others.length) {
			const button = row.createEl("button", { cls: "fm-variant is-new", attr: { type: "button" } });
			setIcon(button.createSpan(), "plus");
			button.createSpan({ text: "Forecast" });
			button.addEventListener("click", add);
		} else {
			// One tile for every other forecast of the month: it shows the chosen one and opens the list.
			const other = !onActual && shown && others.includes(shown) ? shown : null;
			const button = row.createEl("button", { cls: ["fm-variant", "is-choice", other ? "is-active" : ""], attr: { type: "button", "aria-haspopup": "menu", "data-hold": "scenarios" } });
			const head = button.createSpan({ cls: "fm-variant-kind" });
			head.createSpan({ text: other ? this.kindOf(other) : "Scenario" });
			setIcon(head.createSpan({ cls: "fm-card-open", attr: { "aria-hidden": "true" } }), "chevrons-up-down");
			if (other) {
				button.createSpan({ cls: ["fm-variant-value", left(other) < 0 ? "fm-negative" : ""], text: this.plugin.money(left(other)) });
				button.createSpan({ cls: "fm-variant-name", text: other.name });
				if (base !== null && !other.partial && left(other) !== base) this.deltaEl(button.createSpan({ cls: "fm-variant-note" }), left(other) - base, "up");
			} else button.createSpan({ cls: "fm-variant-choose", text: others.length ? `Choose from ${others.length}` : "Add one" });
			button.addEventListener("click", () => {
				if (!others.length) return add();
				const menu = new Menu();
				for (const one of others) menu.addItem((item) => item.setTitle(`${this.plugin.money(left(one), true)} · ${one.name}${one.partial ? " (incomplete)" : ""}`).setChecked(one === other).onClick(() => show(one)));
				menu.addSeparator();
				menu.addItem((item) => item.setTitle("New scenario").setIcon("plus").onClick(add));
				const box = button.getBoundingClientRect();
				menu.showAtPosition({ x: box.left, y: box.bottom + 4 });
			});
		}

		if (onActual) this.actualPanel(body, actions, snapshots, month, bank);
		else if (shown) this.snapshotPanel(body, actions, shown, snapshots, loose ? "" : month, counts);
		else {
			const el = body.createDiv({ cls: "fm-empty" });
			el.createDiv({ cls: "fm-empty-title", text: `No forecast for ${name} yet` });
		}
		const undated = snapshots.filter((s) => !s.at);
		if (undated.length) {
			const section = this.section(body, "Without a month");
			this.picker(section, undated, loose);
		}
		if (counts && shown && !onActual && !loose && shown.path !== counts.path) {
			const free = (s: Snapshot) => flowOf(effectsOf(linesBy(perspective, snapshots, month, s), rules)).free;
			this.whatIf(body, shown, free(shown), shown.partial ? null : free(shown) - free(counts), () => show(counts));
		}
	}

	/** Stays in sight at the bottom while another one than the forecast that counts is open, with what it leaves of the month. */
	private whatIf(body: HTMLElement, shown: Snapshot, free: number, delta: number | null, back: () => void): void {
		const bar = body.createDiv({ cls: "fm-what-if", attr: { role: "status" } });
		const words = bar.createDiv({ cls: "fm-what-if-words" });
		words.createSpan({ cls: "fm-badge", text: this.kindOf(shown) });
		words.createSpan({ cls: "fm-what-if-name", text: shown.name });
		const sum = words.createSpan({ cls: "fm-what-if-sum" });
		sum.createSpan({ cls: free < 0 ? "fm-negative" : "", text: this.plugin.money(free) });
		sum.createSpan({ cls: "fm-muted", text: "left over" });
		if (delta) this.deltaEl(sum, delta, "up");
		chip(bar, "Back to the forecast", "undo-2", back).dataset.hold = "back";
	}

	/** The forecast before `month`, to start a new one from. */
	private latest(snapshots: Snapshot[], month: string): Snapshot | null {
		return effectiveBudget(snapshots, month) ?? timeline(snapshots)[0] ?? null;
	}

	private kindOf(snapshot: Snapshot, month = snapshot.at): string {
		// Confirmed says something about its own month; what carries on after it is expected.
		const kind = snapshot.status === "scenario" ? "Scenario" : snapshot.status === "projection" || snapshot.at !== month ? "Forecast" : "Forecast, confirmed";
		return snapshot.partial ? `${kind}, incomplete` : kind;
	}

	/** What the bank says about the month, next to the forecast that counts in it. */
	private actualPanel(body: HTMLElement, actions: HTMLElement, snapshots: Snapshot[], month: string, bank: BankMonth | null): void {
		if (!bank) {
			const el = body.createDiv({ cls: "fm-empty" });
			el.createDiv({ cls: "fm-empty-title", text: `No actuals for ${atLabel(month, this.plugin.locale)} yet` });
			el.createDiv({ text: `Actuals come from your bank exports once the month is closed: a note with finance: bank and period: ${month}, expected in ${bankFolder(this.plugin.settings) || "the vault root"}. It then shows here, next to the forecast.` });
			return;
		}
		const panel = body.createDiv({ cls: "fm-section" });
		chip(actions, "Accounts and checks", "arrow-left-right", () => this.set({ overview: false, bank: true, bankMonth: bank.path }));
		iconButton(actions, "Open note", "file-text", () => void this.plugin.openNote(bank.path));
		this.problems(panel, bank.problems);
		this.problems(panel, CHECKS.filter((c) => c.field !== "netWorth" || !canCheck(bank)).filter((c) => bank.checks[c.field] === false).map((c) => `The bank note says: ${c.fail.charAt(0).toLowerCase()}${c.fail.slice(1)}.`));
		const compared = budgetActual(bank, snapshots, this.plugin.settings.categories);
		const result = resultOf(bank, compared, this.plugin.settings.categories);
		if (bank.complete) this.verdict(panel, compared);
		if (result) {
			const planned = resultFrom(compared, "budget", this.plugin.settings.categories);
			const cards = panel.createDiv({ cls: "fm-cards" });
			const card = (label: string, cents: number | null, forecast: number | null, sense: Sense) => {
				if (cents === null || forecast === null) return;
				this.card(cards, label, cents, compared.budget ? cents - forecast : null, sense, compared.budget ? `Forecast ${this.plugin.money(forecast)}` : undefined);
			};
			card("Came in", result.income, planned.income, "up");
			// Without living and savings on either side these repeat the cards after them.
			if (result.out !== result.fixed || (compared.budget && planned.out !== planned.fixed)) {
				card("Went out", result.out, planned.out, "down");
				card("Left over", result.left, planned.left, "up");
			}
			card("Fixed costs", result.fixed, planned.fixed, "down");
			card("Left after fixed costs", result.afterFixed, planned.afterFixed, "up");
		}
		if (bank.lines.length) this.budgetActual(panel, compared);
		else panel.createDiv({ cls: "fm-muted", text: "This bank month has totals only, so there is nothing to show per category." });
		this.addsUp(body, bank);
	}

	// --- Does it add up ---

	private checkOf(bank: BankMonth): MonthCheck | null {
		return checkMonth(bank, this.plugin.bankMonths(), this.plugin.snapshots("balance"), this.plugin.series());
	}

	/** The checks of the bank note; whether net worth agrees is worked out here when the note says what the bank did to each position. */
	private checksOf(bank: BankMonth): BankMonth["checks"] {
		const check = this.checkOf(bank);
		return check ? { ...bank.checks, netWorth: check.passes } : bank.checks;
	}

	/** A closed month from three sides: what the forecast, the bank and the balances say, and per position whether the bank explains its balance. */
	private addsUp(body: HTMLElement, bank: BankMonth): void {
		const check = this.checkOf(bank);
		if (!check) return;
		const money = (cents: number) => this.plugin.money(cents);
		const day = (date: string) => atLabel(date, this.plugin.locale);
		const section = this.section(body, `Does ${atLabel(check.month, this.plugin.locale)} add up?`);
		const of = (outcome: CheckRow["outcome"]) => check.rows.filter((r) => r.outcome === outcome);
		const names = (rows: CheckRow[]) => rows.map((r) => r.label).join(", ").replace(/, ([^,]*)$/, " and $1");

		const el = section.createDiv({ cls: "fm-verdict" });
		const off = of("off");
		const exact = of("match");
		if (off.length) el.createSpan({ cls: "fm-negative", text: `Not yet: ${off.map((r) => `${r.label} is ${this.plugin.delta(r.difference ?? 0)} off`).join(", ")}.` });
		else if (exact.length) el.createSpan({ text: `Yes: the bank explains every cent of ${names(exact)}.` });
		else if (check.total) el.createSpan({ text: "No account or loan could be checked yet." });
		else if (check.rows.some((r) => r.end)) el.createSpan({ text: "Not known: no balances from the start of the month." });
		else el.createSpan({ text: `Not known: no balances of ${day(`${shiftMonth(check.month, 1)}-01`)} yet.` });
		const value = of("value").reduce((t, r) => t + (r.type === "debt" ? -1 : 1) * (r.difference ?? 0), 0);
		if (value) el.createSpan({ cls: "fm-muted", text: `Change in value: ${this.plugin.delta(value)}` });

		const cards = section.createDiv({ cls: "fm-cards" });
		const planned = monthFlow(this.plugin.snapshots("budget"), check.month, this.plugin.settings.categories)?.toWealth ?? null;
		const added = bank.netWorthChange;
		if (planned !== null) this.card(cards, "Added by the forecast", planned, null, "up");
		if (added !== null) this.card(cards, "Added by the bank", added, planned === null ? null : added - planned, "up", planned === null ? undefined : "vs the forecast");
		if (check.total) this.card(cards, "Added by the balances", check.total.end - check.total.start, null, "up", `the bank explains ${money(check.total.moved)} of it`);

		const table = section.createDiv({ cls: "fm-table-wrap" }).createEl("table", { cls: "fm-table fm-adds-up" });
		const head = table.createEl("thead").createEl("tr");
		head.createEl("th", { text: "" });
		for (const text of ["Start", "By the bank", "Should be", "Is", "Difference"]) head.createEl("th", { cls: ["fm-num", text === "Start" || text === "Should be" ? "fm-wide" : ""], text });
		const tbody = table.createEl("tbody");
		const cells = (tr: HTMLElement, values: (string | null)[]) => {
			for (const [index, text] of values.entries()) tr.createEl("td", { cls: ["fm-num", index === 0 || index === 2 ? "fm-wide" : ""], text: text ?? "–" });
			return tr.createEl("td", { cls: "fm-num" });
		};
		// The turn of the month is what is expected; a balance of any other day is worth knowing.
		const odd = (date: string, month: string) => date !== `${month}-01` && date !== lastDay(shiftMonth(month, -1));
		for (const row of check.rows) {
			const tr = tbody.createEl("tr");
			const th = tr.createEl("th", { attr: { scope: "row" } });
			th.createSpan({ text: row.label });
			const about = [row.start && odd(row.start.date, check.month) ? `from ${day(row.start.date)}` : "", row.end && odd(row.end.date, shiftMonth(check.month, 1)) ? `read on ${day(row.end.date)}` : ""].filter(Boolean).join(", ");
			if (about) th.createDiv({ cls: "fm-muted", text: about });
			const last = cells(tr, [row.start ? money(row.start.cents) : null, row.moved === null ? null : row.moved ? this.plugin.delta(row.moved) : money(0), row.expected === null ? null : money(row.expected), row.end ? money(row.end.cents) : null]);
			if (row.difference === null) last.createSpan({ cls: "fm-muted", text: "No balance" });
			else if (row.outcome === "match") {
				const mark = last.createSpan({ cls: "fm-check-mark is-good" });
				setIcon(mark, "circle-check");
				mark.createSpan({ cls: "fm-hidden", text: "Adds up" });
			} else {
				last.createSpan({ cls: row.outcome === "off" ? "fm-negative" : "", text: row.difference ? this.plugin.delta(row.difference) : money(0) });
				if (row.outcome === "value") last.createDiv({ cls: "fm-muted", text: "value" });
			}
		}
		if (check.elsewhere) {
			const tr = tbody.createEl("tr");
			tr.createEl("th", { cls: "fm-muted", text: "Other bank accounts", attr: { scope: "row" } });
			cells(tr, [null, this.plugin.delta(check.elsewhere), null, null]).createSpan({ cls: "fm-muted", text: "Not in your assets" });
		}
		if (check.total && check.rows.filter((r) => r.difference !== null).length > 1) {
			const { start, moved, expected, end, difference } = check.total;
			const tr = tbody.createEl("tr", { cls: "fm-row-total" });
			tr.createEl("th", { text: "Total with a balance", attr: { scope: "row" } });
			cells(tr, [money(start), this.plugin.delta(moved), money(expected), money(end)]).createSpan({ text: this.plugin.delta(difference) });
		}
	}

	/** The answer first: how much more or less went out than the forecast, and what did it. */
	private verdict(parent: HTMLElement, compared: BudgetActual): void {
		const told = overForecast(compared);
		if (!told) return;
		const el = parent.createDiv({ cls: "fm-verdict" });
		if (told.delta) el.createSpan({ cls: told.delta > 0 && told.costs > 0 ? "fm-negative" : "", text: `${this.plugin.money(Math.abs(told.delta))} ${told.delta > 0 ? "more" : "less"} went out than the forecast.` });
		else el.createSpan({ text: "As much went out as the forecast." });
		if (!told.most) return;
		const { category, delta, line, payments } = told.most;
		const what = payments.length ? `, largest payments ${payments.map((p) => `${p.label} ${this.plugin.money(p.cents)}`).join(" and ")}` : line && line.toLowerCase() !== category.toLowerCase() ? ` (${line})` : "";
		el.createSpan({ cls: "fm-muted", text: `Most over: ${category || "No category"} ${this.plugin.delta(delta)}${what}` });
	}

	private problems(parent: HTMLElement, list: string[]): void {
		if (!list.length) return;
		const problems = parent.createDiv({ cls: "fm-problems" });
		for (const problem of list) problems.createDiv({ text: problem });
	}

	/** One snapshot: its totals and every line. `month` is null for assets and debts and empty for a budget without one. What can be done with it goes into `actions`. */
	private snapshotPanel(body: HTMLElement, actions: HTMLElement, selected: Snapshot, snapshots: Snapshot[], month: string | null, counts: Snapshot | null): void {
		const kind = selected.kind;
		const rules = this.plugin.settings.categories;
		const panel = body.createDiv({ cls: "fm-section" });
		const counting = selected.path === counts?.path;
		// A forecast without a month stands on no tile, so its name does here.
		if (month === "") panel.createEl("h3", { text: selected.name });
		const carried = !!month && month !== selected.at;
		// A confirmed forecast is not pushed aside by a what-if.
		if (month && !counting && !selected.partial && !(counts?.at === month && counts.status === "actual")) chip(actions, "Make this the forecast", "check", () => void this.plugin.makeForecast(selected));
		if (carried) chip(actions, "Forecast for this month only", "copy-plus", () => this.newSnapshot(selected, month, false));
		iconButton(actions, kind === "budget" ? "Edit this forecast" : "Edit this snapshot", "pencil", () => new NewSnapshotModal(this.plugin.app, this.plugin, kind, selected, true).open());
		if (kind === "balance") iconButton(actions, "Copy to new", "copy-plus", () => this.newSnapshot(selected));
		iconButton(actions, "Open note", "file-text", () => void this.plugin.openNote(selected.path));

		this.problems(panel, selected.problems);

		// The forecast is compared with the month before, another one of the month with the forecast.
		const at = month || selected.at;
		const compared = month ? comparedWith(selected, month, snapshots) : null;
		const before = month === null ? previousOf(selected, snapshots) : (compared?.snapshot ?? null);
		const perspective = this.state.perspective;
		const shares = kind === "budget" && perspective !== "liquidity" ? sharesBy(perspective, snapshots, at, selected) : null;
		const now = shares ? shares.map((s) => s.line) : linesIn(selected, at);
		const earlier = compared ? linesBy(perspective, snapshots, compared.month, compared.snapshot) : (before?.lines ?? []);
		// The totals of an incomplete snapshot miss lines, so only its lines are compared.
		const whole = !selected.partial;
		if (kind === "budget") {
			const effects = effectsOf(now, rules);
			const was = before && whole ? effectsOf(earlier, rules) : null;
			const versus = !before ? "" : !compared ? before.name : compared.month === month ? "the forecast" : atLabel(compared.month, this.plugin.locale);
			const flow = flowOf(effects);
			this.flowCards(panel, flow, was ? flowOf(was) : null, was ? `vs ${versus}` : undefined, true, oneOffsOf(effects).without);
			if (this.calculation && (["afterFixed", "income", "fixed"].includes(this.calculation) || (hasMore(flow) && (this.calculation === "free" || this.calculation === "out" || flow[this.calculation])))) this.receipt(panel, this.calculation, effects, was, versus);
		} else {
			const cards = panel.createDiv({ cls: "fm-cards" });
			const t = balanceTotals(selected.lines);
			const o = before && whole ? balanceTotals(before.lines) : null;
			this.card(cards, "Net worth", t.net, o ? t.net - o.net : null, "up", whole ? this.overYear(selected, timeline(snapshots)) : undefined);
			this.card(cards, "Assets", t.assets, o ? t.assets - o.assets : null, "up");
			this.card(cards, "Debts", t.debts, o ? t.debts - o.debts : null, "down");
		}
		if (before && kind === "balance") panel.createDiv({ cls: "fm-muted fm-versus", text: `vs ${before.name}` });

		const old = new Map(earlier.map((l) => [l.key, l]));
		// What each line comes to in the month: nothing when it takes no part, or is paid or meant for another one.
		const sums = new Map(now.map((l) => [l.key, l.cents]));
		const sumOf = (items: Line[]) => items.reduce((t, l) => t + (sums.get(l.key) ?? 0), 0);
		const reserveOf = (items: Line[]) => sumOf(items.filter((l) => stepOf(l, rules) === "reserve"));
		const elsewhere = new Map<string, Paid>();
		const homes = this.homes;
		// Positions keep the order of the note.
		const ordered = (items: Line[]) => (kind === "budget" ? inOrder(items, homes) : items);
		const lines = panel.createDiv({ cls: "fm-lines" });
		const groupEl = (label: string, sub: string, cents: number, preset: { category?: string; type?: PositionType }, items: Line[], sense: Sense, colour?: string) => {
			const group = lines.createDiv({ cls: "fm-group" });
			const top = group.createDiv({ cls: "fm-group-head" });
			const name = top.createDiv({ cls: "fm-group-name" });
			if (colour) name.createSpan({ cls: ["fm-swatch", colour] });
			name.createSpan({ text: label });
			if (sub) name.createSpan({ cls: "fm-muted", text: sub });
			// Nothing leaves the bank for it, so it is no part of the sum.
			const reserved = kind === "budget" ? reserveOf(items) : 0;
			if (reserved) name.createSpan({ cls: "fm-muted", text: `and ${this.plugin.money(reserved)} set aside, not paid` });
			const extras = kind === "budget" && items.some((l) => stepOf(l, rules) === "living") ? sumOf(items.filter((l) => stepOf(l, rules) === "later")) : 0;
			if (extras) name.createSpan({ cls: "fm-muted", text: `of which ${this.plugin.money(extras)} extras` });
			top.createDiv({ cls: "fm-group-sum", text: this.plugin.money(cents - reserved) });
			const add = top.createEl("button", { cls: "fm-icon-button", attr: { type: "button", "aria-label": `Add a ${KIND_INFO[kind].line.toLowerCase()} to ${label}` } });
			setIcon(add, "plus");
			add.addEventListener("click", () => new LineModal(this.plugin.app, this.plugin, selected, null, preset).open());
			// What has stopped is out of the way until asked for.
			const ended = kind === "budget" ? items.filter((l) => hasStopped(l, at) && !elsewhere.has(l.key)) : [];
			const live = items.filter((l) => !ended.includes(l));
			// Income is one list: which home an allowance is for hardly matters.
			const units = preset.category !== undefined && roleOf(preset.category, rules) === "income" ? [{ unit: "", lines: live }] : byUnit(live, homes);
			for (const part of units) {
				// One sum per home, as soon as a line says which home it belongs to.
				if (kind === "budget" && (units.length > 1 || part.unit)) {
					const sub = group.createDiv({ cls: "fm-unit-head" });
					const home = sub.createSpan({ cls: "fm-unit-name" });
					if (part.unit) setIcon(home.createSpan({ cls: "fm-tag-icon", attr: { "aria-hidden": "true" } }), "house");
					home.createSpan({ text: part.unit || "Other" });
					sub.createSpan({ cls: "fm-group-sum", text: this.plugin.money(sumOf(part.lines) - reserveOf(part.lines)) });
				}
				for (const line of ordered(part.lines)) this.lineRow(group, selected, line, old.get(line.key) ?? null, !!before, sense, at, sums.get(line.key), elsewhere.get(line.key), shares !== null);
			}
			if (ended.length) {
				const shown = this.showStopped.has(label);
				const toggle = group.createEl("button", { cls: "fm-ended", attr: { type: "button", "aria-expanded": String(shown), "data-hold": `stopped ${label}` } });
				setIcon(toggle.createSpan({ cls: "fm-tag-icon", attr: { "aria-hidden": "true" } }), shown ? "chevron-down" : "chevron-right");
				toggle.createSpan({ text: `${ended.length} stopped` });
				toggle.addEventListener("click", () => {
					if (!this.showStopped.delete(label)) this.showStopped.add(label);
					this.render();
				});
				if (shown) for (const line of ordered(ended)) this.lineRow(group, selected, line, null, false, sense, at, undefined, undefined, shares !== null);
			}
		};
		// A line that takes no part in the month stays where it is, so it can be switched on again.
		// A one-off is out of the usual month, and out of the costs of a month it is not for.
		const away = (l: Line) => {
			if (!shares || !l.once) return false;
			const share = shares.find((s) => s.line.key === l.key);
			return perspective === "basic" || (share ? share.moved && !share.paidIn : isSpread(l, at));
		};
		const own = linesOf(selected, at).filter((l) => !away(l));
		// A line for other months stands here as it is paid, perhaps only on the forecast of another month.
		const paidLines = new Map<string, Line>();
		for (const { line, snapshot, paidIn } of shares ?? [])
			if (paidIn) {
				elsewhere.set(line.key, { snapshot, paidIn, off: false, check: own.some((l) => l.key === line.key) ? paymentFor(snapshots, at, line, selected) : null });
				paidLines.set(line.key, line);
			}
		// Switched off it stays in sight, struck through.
		for (const line of shares ? own : []) {
			const payment = elsewhere.has(line.key) ? null : paymentFor(snapshots, at, line, selected);
			if (!payment || !payment.line.cents) continue;
			// In a scenario it may be the forecast that switches the payment off.
			const here = !takesPart(payment.line, payment.month);
			elsewhere.set(line.key, { snapshot: payment.snapshot, paidIn: payment.month, off: true, check: here ? payment : null });
			paidLines.set(line.key, payment.line);
		}
		const all = [...own.map((l) => paidLines.get(l.key) ?? l), ...[...paidLines.values()].filter((l) => !own.some((o) => o.key === l.key))];
		if (kind === "budget") {
			const senseOf = (category: string): Sense => {
				const role = roleOf(category, rules);
				return role === "expense" ? "down" : role === "living" ? null : "up";
			};
			const once = all.filter((l) => l.once);
			if (once.length) {
				const { income, spent, net } = oneOffsOf(effectsOf(now, rules));
				const group = lines.createDiv({ cls: "fm-group is-once" });
				const top = group.createDiv({ cls: "fm-group-head" });
				const name = top.createDiv({ cls: "fm-group-name" });
				setIcon(name.createSpan({ cls: "fm-tag-icon", attr: { "aria-hidden": "true" } }), "zap");
				name.createSpan({ text: "One-off" });
				top.createDiv({ cls: "fm-group-sum", text: net ? this.plugin.delta(net) : this.plugin.money(0) });
				// A one-off counts only in the first month of its forecast, so a month that carries on has no place for a new one.
				if (at === selected.at) {
					const add = top.createEl("button", { cls: "fm-icon-button", attr: { type: "button", "aria-label": "Add a one-off" } });
					setIcon(add, "plus");
					add.addEventListener("click", () => new LineModal(this.plugin.app, this.plugin, selected, null, { once: true }).open());
				}
				const sorted = byCategory(once, categoryOrder(once.map((l) => l.category), rules)).flatMap((g) => ordered(g.lines));
				const sides = [
					{ label: "Income", cents: income, lines: sorted.filter((l) => stepOf(l, rules) === "income") },
					{ label: "Costs", cents: spent, lines: sorted.filter((l) => stepOf(l, rules) !== "income") },
				].filter((side) => side.lines.length);
				for (const side of sides) {
					// The sum of the block is the one of a single side already, but not whether it comes in or goes out.
					const sub = group.createDiv({ cls: "fm-unit-head" });
					sub.createSpan({ cls: "fm-unit-name", text: side.label });
					sub.createSpan({ cls: "fm-group-sum", text: this.plugin.money(side.cents) });
					// Next to the month before every one-off is new; next to another forecast of the same month that says something.
					for (const line of side.lines) this.lineRow(group, selected, line, old.get(line.key) ?? null, old.has(line.key) || (!!before && compared?.month === month), senseOf(line.category), at, sums.get(line.key), elsewhere.get(line.key), shares !== null);
				}
			}
			const usual = all.filter((l) => !l.once);
			for (const g of byCategory(usual, categoryOrder(usual.map((l) => l.category), rules))) {
				const role = roleOf(g.category, rules);
				groupEl(g.category || "No category", role === "income" || role === "expense" || ROLE_LABEL[role].toLowerCase() === g.category.toLowerCase() ? "" : ROLE_LABEL[role], sumOf(g.lines), { category: g.category }, g.lines, senseOf(g.category), role === "income" || role === "living" ? undefined : this.categoryColour(g.category));
			}
		} else {
			for (const type of ["asset", "debt"] as PositionType[]) {
				const typed = selected.lines.filter((l) => l.type === type);
				for (const g of byCategory(typed, categoryOrder(typed.map((l) => l.category), []))) groupEl(g.category || "No group", TYPE_LABEL[type], g.cents, { category: g.category, type }, g.lines, type === "asset" ? "up" : "down");
			}
		}
		// As in a cash book: the line under it, and what it comes to.
		if (kind === "budget" && whole) {
			const flow = flowOf(effectsOf(now, rules));
			const box = panel.createDiv({ cls: "fm-receipt fm-closing" });
			const row = (label: string, cents: number, cls: string) => {
				const el = box.createDiv({ cls: ["fm-receipt-row", cls] });
				el.createSpan({ cls: "fm-receipt-name", text: label });
				el.createSpan({ cls: "fm-receipt-delta" });
				el.createSpan({ cls: ["fm-num", cls === "is-total" && cents < 0 ? "fm-negative" : ""], text: cls === "is-minus" ? `− ${this.plugin.money(cents)}` : this.plugin.money(cents) });
			};
			row("Comes in", flow.income, "");
			row("Goes out", flow.out, "is-minus");
			row(hasMore(flow) ? "Left over" : TOTAL_LABEL.afterFixed, flow.free, "is-total");
		}
		const add = panel.createEl("button", { cls: "fm-chip fm-add-line", attr: { type: "button" } });
		setIcon(add.createSpan(), "plus");
		add.createSpan({ text: `Add ${KIND_INFO[kind].line.toLowerCase()}` });
		add.addEventListener("click", () => new LineModal(this.plugin.app, this.plugin, selected, null).open());
	}

	private picker(body: HTMLElement, snapshots: Snapshot[], selected: Snapshot | null): void {
		const picker = body.createDiv({ cls: "fm-picker", attr: { role: "tablist" } });
		for (const snapshot of snapshots) {
			const active = snapshot.path === selected?.path;
			const chip = picker.createEl("button", { cls: ["fm-pick", active ? "is-active" : ""], attr: { role: "tab", "aria-selected": String(active), type: "button" } });
			chip.createDiv({ cls: "fm-pick-name", text: snapshot.name });
			const sub = chip.createDiv({ cls: "fm-pick-sub", text: snapshot.at ? (snapshot.kind === "budget" ? `From ${shortMonth(snapshot.at, true, this.plugin.locale)}` : atLabel(snapshot.at, this.plugin.locale)) : "No date" });
			if (snapshot.status === "projection") sub.appendText(snapshot.kind === "budget" ? " · forecast" : " · projection");
			chip.addEventListener("click", () => this.select(snapshot));
		}
	}

	/** A line with `here` what it comes to in the month. With `elsewhere` its payment is for other months: it is changed where it is paid. */
	private lineRow(parent: HTMLElement, shown: Snapshot, line: Line, before: Line | null, compared: boolean, sense: Sense, at: string, here?: number, elsewhere?: Paid, costs = false): void {
		const snapshot = elsewhere?.snapshot ?? shown;
		const month = elsewhere?.paidIn ?? at;
		const budget = snapshot.kind === "budget";
		const stopped = budget && hasStopped(line, month);
		const on = !budget || (elsewhere ? !elsewhere.off : takesPart(line, month));
		const row = parent.createDiv({ cls: ["fm-line-row", budget ? "has-check" : "", on ? "" : "is-off", budget && on && (!here || stepOf(line, this.plugin.settings.categories) === "reserve") ? "is-not-due" : ""] });
		if (budget) {
			const check = row.createEl("input", { attr: { type: "checkbox", "aria-label": month ? `${line.label} takes part in ${atLabel(at, this.plugin.locale)}` : line.label, "data-hold": `check ${line.key}` } });
			check.checked = on;
			check.disabled = !month;
			const target = elsewhere ? elsewhere.check : costs && isMoved(line) ? null : { snapshot, month };
			check.addEventListener("change", () => {
				if (target) return void this.plugin.editLines(target.snapshot.path, (lines) => lines.map((l) => (l.key === line.key ? withMonth(l, target.month, check.checked) : l)));
				check.checked = on;
				new Notice("Switch this line under As paid, in the month it is paid.");
			});
		}
		// The line as it is by then: it may have been changed since this row was drawn.
		const edit = () => void this.plugin.lineNow(snapshot, line).then((now) => new LineModal(this.plugin.app, this.plugin, snapshot, now, {}, month).open());
		if (budget) this.lineName(row, snapshot, line, !on && !stopped, month, costs);
		else {
			const name = row.createEl("button", { cls: "fm-line-name", attr: { type: "button" } });
			name.createSpan({ text: line.label });
			const sub = [line.owner, line.note].filter(Boolean).join(" · ");
			if (sub) name.createSpan({ cls: "fm-muted fm-line-sub", text: sub });
			name.addEventListener("click", edit);
		}
		const delta = row.createDiv({ cls: "fm-line-delta" });
		// Switched off it still shows what it would be.
		const cents = !budget ? line.cents : on ? (here ?? 0) : overMonths([line], 1)[0].cents;
		if (!on) delta.empty();
		else if (compared && !before) tag(delta, "New", "is-new");
		else if (before && before.cents !== cents) this.deltaEl(delta, cents - before.cents, sense);
		row.createDiv({ cls: "fm-amount", text: this.plugin.money(cents) });
		const more = row.createEl("button", { cls: "fm-icon-button", attr: { type: "button", "aria-label": `More for ${line.label}` } });
		setIcon(more, "more-horizontal");
		more.addEventListener("click", (event) => {
			const menu = new Menu();
			menu.addItem((item) => item.setTitle("Edit").setIcon("pencil").onClick(edit));
			if (snapshot.kind === "budget") this.fromHere(menu, snapshot, line, month, stopped);
			menu.addItem((item) =>
				item
					.setTitle(!budget ? "Remove from this snapshot" : month && month !== snapshot.at ? `Remove from ${atLabel(snapshot.at, this.plugin.locale)} on` : "Remove from this forecast")
					.setIcon("trash-2")
					.onClick(() => void this.plugin.editLines(snapshot.path, (lines) => lines.filter((l) => l.key !== line.key), `${line.label}: removed`)),
			);
			menu.showAtMouseEvent(event);
		});
	}

	/** Who and what, then quiet words about it: `Fastline · Internet · Fiber 1000`. The name opens the line with its history and every label, the type the history of everything like it. */
	private lineName(row: HTMLElement, snapshot: Snapshot, line: Line, skipped: boolean, month: string, costs: boolean): void {
		const cell = row.createDiv({ cls: "fm-line-words" });
		const rules = this.plugin.settings.categories;
		const product = shortName(line);
		const main = line.provider || product;
		const history = (single: boolean) => () => void this.plugin.lineNow(snapshot, line).then((now) => new HistoryModal(this.plugin.app, this.plugin, snapshot, now, single, month).open());
		const name = cell.createEl("button", { cls: "fm-line-name", text: main, attr: { type: "button", "aria-label": `${lineTitle(line)}: details and history`, "data-hold": `line ${line.key}` } });
		name.addEventListener("click", history(true));
		const said = [main, line.sort ?? ""].map((s) => s.toLowerCase());
		if (line.sort && line.sort.toLowerCase() !== main.toLowerCase()) {
			const type = cell.createEl("button", { cls: "fm-tag is-type", text: line.sort, attr: { type: "button", "aria-label": `${line.sort}: history`, "data-hold": `type ${line.key}` } });
			type.addEventListener("click", history(false));
		}
		const facts = said.includes(product.toLowerCase()) ? [] : [product];
		// Without a heading per home or category the line says it, unless its name or type does already.
		const unit = line.unit ?? "";
		if (unit && (line.once || roleOf(line.category, rules) === "income") && ![main, product, line.sort ?? ""].some((s) => s.toLowerCase().includes(unit.toLowerCase()))) facts.push(unit);
		if (line.once && line.category && !said.includes(line.category.toLowerCase())) facts.push(line.category);
		facts.push(...lineFacts(line, this.plugin.locale, costs || hasStopped(line, month) ? null : payment(line, (cents) => this.plugin.money(cents), this.plugin.locale)));
		if (stepOf(line, rules) === "reserve") facts.push("set aside, not paid");
		if (skipped) facts.push("not this month");
		if (facts.length) cell.createSpan({ cls: "fm-line-product", text: facts.join(" · ") });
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
		if (laterWith(snapshot, line, this.plugin.snapshots("budget")).length)
			menu.addItem((i) => i.setTitle("Use this amount in later forecasts").setIcon("arrow-right-to-line").onClick(() => void this.plugin.amountToLater(snapshot, line)));
		const units = [...new Set(this.plugin.snapshots("budget").flatMap((s) => s.lines.filter((l) => l.category.toLowerCase() === line.category.toLowerCase()).map((l) => l.unit ?? "")).filter(Boolean))].filter((u) => u.toLowerCase() !== (line.unit ?? "").toLowerCase());
		if (units.length) {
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
		// The actuals have no view of their own: the one to return to is kept.
		return { ...this.cockpit.state, perspective: this.cockpit.before ?? this.cockpit.state.perspective };
	}

	async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const raw = typeof state === "object" && state !== null ? (state as Record<string, unknown>) : {};
		const kind = parseKind(raw.kind);
		if (kind) this.cockpit.state.kind = kind;
		if ("month" in raw) this.cockpit.state.month = typeof raw.month === "string" && isMonth(raw.month) ? raw.month : null;
		if (typeof raw.overview === "boolean") this.cockpit.state.overview = raw.overview;
		if (raw.nav !== undefined) this.cockpit.state.nav = parseNav(raw.nav);
		if (raw.screen === "dashboard" || raw.screen === "snapshots") this.cockpit.state.screen = raw.screen;
		if (typeof raw.position === "string") this.cockpit.state.position = raw.position;
		if ("actual" in raw) this.cockpit.state.actual = raw.actual === true;
		if (raw.perspective === "liquidity" || raw.perspective === "costs" || raw.perspective === "basic") this.cockpit.state.perspective = raw.perspective;
		// What really happened is about the bank.
		this.cockpit.before = this.cockpit.state.actual ? this.cockpit.state.perspective : null;
		if (this.cockpit.state.actual) this.cockpit.state.perspective = "liquidity";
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
