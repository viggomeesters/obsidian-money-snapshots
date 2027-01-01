import { setIcon } from "obsidian";
import { iconButton } from "./head.ts";
import { budgetActual, resultOf, type BankMonth, type MonthResult } from "./bank.ts";
import { sharesBy, type Perspective } from "./covers.ts";
import { effectsOf, flowOf, hasMore, oneOffsOf, yearFlow, yearSpan } from "./flows.ts";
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

/** The first and the last year to step to: one further than the last one, to plan ahead. */
export function yearsShown(plugin: MoneySnapshots): { first: string; last: string } {
	const today = dateKey(new Date());
	const span = yearSpan([...plugin.snapshots("budget").map((s) => s.at), ...plugin.bankMonths().map((m) => m.period)], today);
	return { first: [span[0] ?? today, today].sort()[0].slice(0, 4), last: String(Number(span[span.length - 1] ?? today.slice(0, 4)) + 1) };
}

/**
 * A year as twelve blocks that stay in place, January to December. Each shows
 * what the forecast leaves after fixed costs, and what was really left then
 * once the bank month is there. By costs or basic every amount stands in the month it is
 * for, which no bank month can confirm. A month that ends short after everything says so. A mark says that one-offs make the difference. Every month can be opened, also an empty one.
 */
export function yearBar(parent: HTMLElement, plugin: MoneySnapshots, year: string, month: string | null, open: (month: string) => void, turn: (year: string) => void, perspective: Perspective = "liquidity"): void {
	const snapshots = plugin.snapshots("budget");
	const today = dateKey(new Date());
	const { first, last } = yearsShown(plugin);
	const box = parent.createDiv({ cls: "fm-year", attr: { role: "group", "aria-label": year } });
	const step = (by: number, icon: string, label: string) => {
		const to = String(Number(year) + by);
		iconButton(box, label, icon, to < first || to > last ? null : () => turn(to));
	};
	step(-1, "chevron-left", "Previous year");
	const grid = box.createDiv({ cls: "fm-months" });
	step(1, "chevron-right", "Next year");
	for (const { month: one, flow } of yearFlow(snapshots, year, plugin.settings.categories).months) {
		const bank = perspective === "liquidity" ? bankOf(plugin, one) : null;
		const effects = !flow ? [] : perspective === "liquidity" ? flow.effects : effectsOf(sharesBy(perspective, snapshots, one).map((s) => s.line), plugin.settings.categories);
		const sums = flow ? flowOf(effects) : null;
		const left = sums?.afterFixed ?? null;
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
		// What is left after fixed costs can look fine while the month ends short. Once the month is closed the bank says whether it did.
		const end = bank?.complete ? (result?.left ?? 0) : sums && hasMore(sums) ? sums.free : 0;
		if (end < 0) {
			const short = block.createSpan({ cls: "fm-month-short fm-negative", text: `${plugin.money(-end, true)} short`, attr: { title: `${plugin.money(-end)} short after living and savings` } });
			short.createSpan({ cls: "fm-hidden", text: " after everything" });
		}
		if (bank) {
			const actual = block.createSpan({ cls: ["fm-month-actual", (result?.afterFixed ?? 0) < 0 ? "fm-negative" : ""] });
			setIcon(actual.createSpan({ cls: "fm-month-check" }), bank.complete ? "check" : "circle-dashed");
			actual.createSpan({ cls: "fm-hidden", text: bank.complete ? "Really left " : "So far " });
			actual.createSpan({ text: result && result.afterFixed !== null ? plugin.money(result.afterFixed, true) : "–" });
		}
	}
	const blocks = [...grid.querySelectorAll<HTMLButtonElement>("button")];
	for (const [index, block] of blocks.entries()) block.addEventListener("click", () => open(`${year}-${String(index + 1).padStart(2, "0")}`));
	if (month) box.createDiv({ cls: "fm-hidden", text: `${atLabel(month, plugin.locale)} is open` });
}
