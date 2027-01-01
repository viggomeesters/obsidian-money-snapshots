import { Modal, setIcon, type App } from "obsidian";
import { colourClass, stepChart, tipRow, type StepLine } from "./charts.ts";
import { historyOf, monthRows, ownersOf, spanOf, topicOf, type Spell, type Topic } from "./history.ts";
import { coversLabel, leewayTag, rhythm, tag } from "./labels.ts";
import { LineModal } from "./modals.ts";
import { sourceParts } from "./flows.ts";
import { atLabel, dateKey, lineTitle, monthsBetween, nextMonth, paymentOf, perMonth, shiftMonth, shortMonth, type Line, type Snapshot } from "./model.ts";
import type MoneySnapshots from "./main.ts";

/** What was paid for something over the years, month by month; opened from a line it also tells about that line. */
export class HistoryModal extends Modal {
	private readonly topic: Topic;
	private owner: string | null;

	constructor(
		app: App,
		private readonly plugin: MoneySnapshots,
		private readonly snapshot: Snapshot,
		private readonly line: Line,
		/** False for the whole type, such as every internet line. */
		private readonly single: boolean,
		/** The month on screen. */
		private readonly month = "",
	) {
		super(app);
		this.topic = topicOf(line);
		this.owner = line.owner || null;
	}

	onOpen(): void {
		this.modalEl.addClasses(["fm-modal", "fm-history"]);
		this.draw();
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private draw(): void {
		const { contentEl: el, line } = this;
		el.empty();
		this.setTitle(this.single ? lineTitle(line) : this.topic.sort || lineTitle(line));
		if (this.single) this.facts(el);
		const snapshots = this.plugin.snapshots("budget");
		const all = ownersOf(snapshots, this.topic);
		const owners = all.filter(Boolean);
		if (all.length > 1) {
			const row = el.createDiv({ cls: "fm-screens", attr: { role: "group" } });
			for (const owner of [null, ...owners]) {
				const active = (owner ?? "").toLowerCase() === (this.owner ?? "").toLowerCase();
				const button = row.createEl("button", { cls: ["fm-screen", active ? "is-active" : ""], text: owner ?? "Everyone", attr: { type: "button", "aria-pressed": String(active) } });
				button.addEventListener("click", () => {
					this.owner = owner;
					this.draw();
				});
			}
		}
		const spells = historyOf(snapshots, this.topic, this.owner);
		// The latest providers come first, so they have a colour of their own when there are many.
		const names = [...new Set([...spells].reverse().map((s) => this.nameOf(s).toLowerCase()))];
		const colour = (s: Spell) => colourClass(names.indexOf(this.nameOf(s).toLowerCase()));
		this.chart(el, spells, colour);
		this.ledger(el, spells, colour);
	}

	/** The provider, else the latest name. */
	private nameOf(spell: Spell): string {
		return spell.provider || spell.steps[spell.steps.length - 1].name;
	}

	private facts(el: HTMLElement): void {
		const { line, snapshot, plugin } = this;
		const top = el.createDiv({ cls: "fm-history-top" });
		const amount = top.createDiv();
		amount.createDiv({ cls: "fm-history-amount", text: plugin.money(paymentOf(line)) });
		if (line.every && !line.once) amount.createDiv({ cls: "fm-muted", text: `${plugin.money(perMonth(line))} a month` });
		const edit = top.createEl("button", { cls: "fm-chip", attr: { type: "button" } });
		setIcon(edit.createSpan(), "pencil");
		edit.createSpan({ text: "Edit" });
		edit.addEventListener("click", () => {
			this.close();
			void plugin.lineNow(snapshot, line).then((now) => new LineModal(this.app, plugin, snapshot, now, {}, this.month).open());
		});
		const tags = el.createDiv({ cls: "fm-tags" });
		if (line.sort) tag(tags, line.sort, "is-type");
		if (line.unit) tag(tags, line.unit, "", "house");
		if (line.owner) tag(tags, line.owner, "is-owner", "user");
		tag(tags, rhythm(line, plugin.locale), line.every || line.once ? "is-rhythm" : "", "calendar-sync");
		if (line.covers) tag(tags, coversLabel(line.covers, plugin.locale), "is-rhythm", "calendar-range");
		if (line.account) tag(tags, line.account, "", "credit-card");
		if (line.leeway) leewayTag(tags, line.leeway);
		if (line.stopped) tag(tags, `Stops ${atLabel(line.stopped, plugin.locale)}`, "is-stopped", "circle-stop");
		if (line.checked) tag(tags, `Checked ${atLabel(line.checked, plugin.locale)}`, "is-wealth", "check");
		if (line.note) {
			// Written by hand once: it does not follow the amount.
			const note = el.createDiv({ cls: "fm-history-note" });
			note.createSpan({ cls: "fm-muted", text: "Your note: " });
			note.appendText(line.note);
		}
		if (line.origin) {
			const source = el.createDiv({ cls: "fm-history-source" });
			setIcon(source.createSpan({ cls: "fm-tag-icon" }), "link");
			for (const part of sourceParts(line.origin)) {
				if (part.url) source.createEl("a", { cls: "external-link", text: part.text, href: part.url });
				else if (part.note) {
					const note = part.note;
					source.createEl("a", { cls: "internal-link", text: part.text, href: "#" }).addEventListener("click", (event) => {
						event.preventDefault();
						this.close();
						void this.app.workspace.openLinkText(note, snapshot.path, "tab");
					});
				} else source.appendText(part.text);
			}
		}
	}

	private chart(el: HTMLElement, spells: Spell[], colour: (s: Spell) => string): void {
		const span = spanOf(spells, dateKey(new Date()));
		// One amount that never changed needs no chart.
		if (!span || spells.reduce((n, s) => n + s.steps.length, 0) < 2) return;
		const place = (month: string) => monthsBetween(span.from, month);
		const lines: StepLine[] = spells.map((s) => ({
			colour: colour(s),
			steps: s.steps.map((step, i) => ({
				start: place(step.at),
				end: place(s.steps[i + 1]?.at ?? (s.to ? nextMonth(s.to) : span.to)),
				cents: step.cents,
				light: step.expected,
				tip: (tip) => {
					tip.createDiv({ cls: "fm-tip-title", text: `From ${atLabel(step.at, this.plugin.locale)}` });
					tipRow(tip, [this.nameOf(s), s.owner].filter(Boolean).join(" · "), this.plugin.money(step.cents), colour(s));
				},
			})),
		}));
		const years: { at: number; text: string }[] = [];
		for (let y = Number(span.from.slice(0, 4)); y <= Number(span.to.slice(0, 4)); y++) if (`${y}-01` >= span.from) years.push({ at: place(`${y}-01`), text: String(y) });
		if (!years.length) years.push({ at: 0, text: shortMonth(span.from, true, this.plugin.locale) });
		stepChart(el, lines, place(span.to), years, (cents) => this.plugin.money(cents, true), `${this.topic.sort || lineTitle(this.line)} per month over time`);
	}

	/** One row per month, the earliest first, as in a ledger. */
	private ledger(el: HTMLElement, spells: Spell[], colour: (s: Spell) => string): void {
		const span = spanOf(spells, dateKey(new Date()));
		if (!span) return;
		const now = dateKey(new Date()).slice(0, 7);
		const withOwner = new Set(spells.map((s) => s.owner)).size > 1;
		const withHome = new Set(spells.map((s) => s.unit)).size > 1;
		const list = el.createEl("ol", { cls: "fm-ledger", attr: { tabindex: "0", "aria-label": "Month by month" } });
		let last = "";
		let current: HTMLElement | null = null;
		for (const { month, spell, step, delta } of monthRows(spells, shiftMonth(span.to, -1))) {
			const row = list.createEl("li", { cls: ["fm-ledger-row", step?.expected ? "is-expected" : "", month === now ? "is-now" : "", month !== last && month.endsWith("-01") ? "is-year" : ""] });
			const when = row.createSpan({ cls: "fm-ledger-month" });
			when.createSpan({ cls: month === last ? "fm-hidden" : [], text: month });
			last = month;
			if (!spell || !step) {
				const none = row.createSpan({ cls: "fm-ledger-what" });
				none.createSpan({ text: "…", attr: { "aria-hidden": "true" } });
				none.createSpan({ cls: "fm-hidden", text: "No amount" });
				continue;
			}
			if (month <= now) current = row;
			const what = row.createSpan({ cls: "fm-ledger-what" });
			what.createSpan({ cls: ["fm-swatch", colour(spell)] });
			what.createSpan({ text: this.nameOf(spell) });
			if (withHome && spell.unit) tag(what, spell.unit, "", "house");
			if (withOwner && spell.owner) tag(what, spell.owner, "is-owner", "user");
			// The product only where it is new, so the list stays one of amounts.
			if (step.at === month && ![this.nameOf(spell), this.topic.sort].some((said) => said.toLowerCase() === step.name.toLowerCase())) what.createSpan({ cls: "fm-muted", text: step.name });
			row.createSpan({ cls: "fm-muted fm-num fm-ledger-delta", text: delta ? this.plugin.delta(delta) : "" });
			row.createSpan({ cls: "fm-num", text: this.plugin.money(step.cents) });
		}
		// A long list opens at today; the years before it are a scroll up.
		if (current) list.scrollTop = Math.max(0, current.offsetTop - list.offsetTop - list.clientHeight * 0.7);
	}
}
