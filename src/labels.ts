import { setIcon } from "obsidian";
import { atLabel, dueMonths, EVERY_LABEL, LEEWAY_LABEL, shortMonth, type Leeway, type Line } from "./model.ts";

const LEEWAY_ICON: Record<Leeway, string> = { fixed: "lock", cancellable: "scissors", target: "target", deferrable: "hourglass", wealth: "trending-up" };

/** A small coloured label; the colour comes from the class. */
export function tag(parent: HTMLElement, text: string, cls = "", icon = ""): HTMLElement {
	const el = parent.createSpan({ cls: ["fm-tag", cls] });
	if (icon) setIcon(el.createSpan({ cls: "fm-tag-icon", attr: { "aria-hidden": "true" } }), icon);
	el.createSpan({ text });
	return el;
}

/** What can be done about a cost. */
export function leewayTag(parent: HTMLElement, leeway: Leeway): void {
	tag(parent, LEEWAY_LABEL[leeway], `is-${leeway}`, LEEWAY_ICON[leeway]);
}

/** `Yearly · Mar`, `Quarterly · Jan, Apr, Jul, Oct`; `Yearly · spread` when nobody knows the month. */
export function rhythm(line: Line, locale?: string): string {
	if (line.once) return "One-off";
	if (!line.every) return EVERY_LABEL.month;
	const months = dueMonths(line).map((m) => shortMonth(`2000-${String(m).padStart(2, "0")}`, false, locale));
	return `${EVERY_LABEL[line.every]} · ${months.join(", ") || "spread"}`;
}

/** What is paid at a time and in which months, such as `€240.00 in Mar`. */
export function payment(line: Line, money: (cents: number) => string, locale?: string): string {
	const months = dueMonths(line).map((m) => shortMonth(`2000-${String(m).padStart(2, "0")}`, false, locale));
	return months.length ? `${money(line.cents)} in ${months.join(", ")}` : `${money(line.cents)}, month unknown`;
}

/** The labels of a budget line in a list: only what makes it different from a plain monthly cost. `paid` stands for the rhythm under a heading that names it. */
export function lineTags(parent: HTMLElement, line: Line, locale?: string, paid?: string): void {
	if (line.owner) tag(parent, line.owner, "is-owner", "user");
	if (line.leeway && line.leeway !== "fixed") leewayTag(parent, line.leeway);
	if (line.every && !line.once) tag(parent, paid ?? rhythm(line, locale), "is-rhythm", "calendar-sync");
	if (line.once && paid === undefined) tag(parent, "One-off", "is-rhythm", "zap");
	if (line.stopped) tag(parent, `Stops ${atLabel(line.stopped, locale)}`, "is-stopped", "circle-stop");
}
