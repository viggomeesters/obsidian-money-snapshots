import { setIcon } from "obsidian";
import { budgetActual, resultOf, type BankMonth, type MonthResult } from "./bank.ts";
import { sharesBy, type Perspective } from "./covers.ts";
import { effectsOf, flowOf, oneOffsOf, yearFlow, yearSpan } from "./flows.ts";
import { atLabel, dateKey, shortMonth, type Snapshot } from "./model.ts";
import type MoneySnapshots from "./main.ts";

/** The bank month of `month`; the last note counts when there are two. */
export function bankOf(plugin: MoneySnapshots, month: string): BankMonth | null {
	return plugin.bankMonths().filter((m) => m.period === month).pop() ?? null;
}

/** What really came in and went out in a bank month. */
export function resultIn(plugin: MoneySnapshots, bank: BankMonth, snapshots: Snapshot[]): MonthResult | null {
	return resultOf(bank, budgetActual(bank, snapshots, plugin.settings.categories), plugin.settings.categories);
}

/**
 * A year as twelve blocks that stay in place, January to December. Each shows
 * what the forecast leaves after fixed costs, and what was really left then
 * once the bank month is there. By costs or basic every amount stands in the month it is
 * for, which no bank month can confirm. A mark says that one-offs make the difference. Every month can be opened, also an empty one.
 */
export function yearBar(parent: HTMLElement, plugin: MoneySnapshots, year: string, month: string | null, open: (month: string) => void, turn: (year: string) => void, perspective: Perspective = "liquidity"): void {
	const snapshots = plugin.snapshots("budget");
	const today = dateKey(new Date());
	const span = yearSpan([...snapshots.map((s) => s.at), ...plugin.bankMonths().map((m) => m.period)], today);
	const first = [span[0] ?? today, today].sort()[0].slice(0, 4);
	// One year further than the last one, to plan ahead.
	const last = String(Number(span[span.length - 1] ?? today.slice(0, 4)) + 1);
	const box = parent.createDiv({ cls: "fm-year" });
	const head = box.createDiv({ cls: "fm-year-head" });
	const step = (by: number, icon: string, label: string) => {
		const to = String(Number(year) + by);
		const button = head.createEl("button", { cls: "fm-icon-button", attr: { type: "button", "aria-label": label, "data-hold": label } });
		setIcon(button, icon);
		button.disabled = to < first || to > last;
		button.addEventListener("click", () => turn(to));
	};
	step(-1, "chevron-left", "Previous year");
	head.createSpan({ cls: "fm-year-name", text: year });
	step(1, "chevron-right", "Next year");
	const grid = box.createDiv({ cls: "fm-months" });
	for (const { month: one, flow } of yearFlow(snapshots, year, plugin.settings.categories).months) {
		const bank = perspective === "liquidity" ? bankOf(plugin, one) : null;
		const effects = !flow ? [] : perspective === "liquidity" ? flow.effects : effectsOf(sharesBy(perspective, snapshots, one).map((s) => s.line), plugin.settings.categories);
		const left = flow ? flowOf(effects).afterFixed : null;
		const usual = oneOffsOf(effects).without.afterFixed;
		const result = bank ? resultIn(plugin, bank, snapshots) : null;
		const active = one === month;
		const block = grid.createEl("button", { cls: ["fm-month", active ? "is-active" : "", one === today.slice(0, 7) ? "is-now" : "", flow || bank ? "" : "is-empty"], attr: { type: "button", "aria-pressed": String(active), "data-hold": `month ${one}` } });
		const name = block.createSpan({ cls: "fm-month-name" });
		name.createSpan({ text: shortMonth(one, false, plugin.locale) });
		if (left !== null && left !== usual) {
			const text = `${plugin.money(usual, true)} without one-offs`;
			setIcon(name.createSpan({ cls: "fm-month-once", attr: { title: text, "aria-hidden": "true" } }), "zap");
			name.createSpan({ cls: "fm-hidden", text });
		}
		block.createSpan({ cls: ["fm-month-value", left !== null && left < 0 ? "fm-negative" : ""], text: left === null ? "–" : plugin.money(left, true) });
		// Every block has the line of the actuals, so the row keeps its height.
		const actual = block.createSpan({ cls: ["fm-month-actual", (result?.afterFixed ?? 0) < 0 ? "fm-negative" : ""] });
		if (bank) {
			setIcon(actual.createSpan({ cls: "fm-month-check" }), bank.complete ? "check" : "circle-dashed");
			actual.createSpan({ cls: "fm-hidden", text: bank.complete ? "Really left " : "So far " });
			actual.createSpan({ text: result && result.afterFixed !== null ? plugin.money(result.afterFixed, true) : "–" });
		}
	}
	const blocks = [...grid.querySelectorAll<HTMLButtonElement>("button")];
	for (const [index, block] of blocks.entries()) block.addEventListener("click", () => open(`${year}-${String(index + 1).padStart(2, "0")}`));
	grid.setAttribute("role", "group");
	if (month) box.createDiv({ cls: "fm-hidden", text: `${atLabel(month, plugin.locale)} is open` });
}
