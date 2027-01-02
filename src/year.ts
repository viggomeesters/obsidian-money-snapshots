import { setIcon } from "obsidian";
import { iconButton } from "./head.ts";
import { budgetActual, resultOf, type BankMonth, type MonthResult } from "./bank.ts";
import { sharesBy, type Perspective } from "./covers.ts";
import { effectsOf, flowOf, hasMore, yearFlow, yearSpan } from "./flows.ts";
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
 * what is left after fixed costs and after everything: by the forecast, and
 * both by the bank once its month is complete. By costs or basic every amount stands in the month it is
 * for, which no bank month can confirm. A month that ends short after everything says so. Every month can be opened, also an empty one.
 */
export function yearBar(parent: HTMLElement, plugin: MoneySnapshots, year: string, month: string | null, open: (month: string) => void, turn: (year: string) => void, perspective: Perspective = "liquidity"): void {
	const snapshots = plugin.snapshots("budget");
	const today = dateKey(new Date());
	const { first, last } = yearsShown(plugin);
	const wrap = parent.createDiv({ cls: "fm-year-wrap" });
	const key = wrap.createDiv({ cls: "fm-year-key" });
	let both = false;
	let closed = false;
	const box = wrap.createDiv({ cls: "fm-year", attr: { role: "group", "aria-label": year } });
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
		// Both amounts of a block come from the same place: the bank once the month is closed, until then the forecast.
		const result = bank?.complete ? resultIn(plugin, bank, snapshots) : null;
		const paid = result && result.afterFixed !== null ? result : null;
		// A note with totals only knows nothing of fixed costs, but it does know how the month ended.
		const ended = paid ?? result;
		const left = paid ? paid.afterFixed : (sums?.afterFixed ?? null);
		const active = one === month;
		const block = grid.createEl("button", { cls: ["fm-month", active ? "is-active" : "", one === today.slice(0, 7) ? "is-now" : "", flow || bank ? "" : "is-empty"], attr: { type: "button", "aria-pressed": String(active), "data-hold": `month ${one}` } });
		const name = block.createSpan({ cls: "fm-month-name" });
		name.createSpan({ text: shortMonth(one, false, plugin.locale) });
		block.createSpan({ cls: ["fm-month-value", left !== null && left < 0 ? "fm-negative" : ""], text: left === null ? "–" : plugin.money(left, true) });
		if (bank) {
			const mark = name.createSpan({ cls: "fm-month-check" });
			setIcon(mark, paid ? "check" : "circle-dashed");
			mark.createSpan({ cls: "fm-hidden", text: paid ? "by the bank" : ended ? "left after everything by the bank, left after fixed costs by the forecast" : "by the forecast, the bank month is not complete" });
			if (paid) closed = true;
		}
		// What is left after fixed costs can look fine while the month ends short.
		const end = ended ? ended.left : sums && hasMore(sums) ? sums.free : null;
		if (end !== null) {
			both = true;
			const small = block.createSpan({ cls: ["fm-month-end", end <= -50 ? "fm-negative" : ""], text: `${plugin.money(Math.abs(end) < 50 ? 0 : Math.abs(end), true)} ${end <= -50 ? "short" : "left"}` });
			small.createSpan({ cls: "fm-hidden", text: " after everything" });
		}
	}
	const blocks = [...grid.querySelectorAll<HTMLButtonElement>("button")];
	for (const [index, block] of blocks.entries()) block.addEventListener("click", () => open(`${year}-${String(index + 1).padStart(2, "0")}`));
	key.createSpan({ cls: "fm-year-main", text: "Left after fixed costs" });
	if (both) key.createSpan({ text: "and below it after everything" });
	if (closed) {
		const real = key.createSpan({ cls: "fm-month-check" });
		setIcon(real, "check");
		real.createSpan({ text: "by the bank" });
	}
	if (month) box.createDiv({ cls: "fm-hidden", text: `${atLabel(month, plugin.locale)} is open` });
}
