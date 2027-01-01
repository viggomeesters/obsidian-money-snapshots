import { setIcon } from "obsidian";
import { atLabel, dueMonths, EVERY_LABEL, LEEWAY_LABEL, paymentOf, shortMonth, type Leeway, type Line } from "./model.ts";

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

/** What a payment is for when that is not the month it is paid in. */
export function coversLabel(covers: string, locale?: string): string {
	const fixed: Record<string, string> = { "previous month": "Paid a month later", "next month": "Paid a month ahead", "previous quarter": "Paid after the quarter", year: "For the whole year" };
	if (fixed[covers]) return fixed[covers];
	const [from, to = from] = covers.split(" to ").map((m) => m.slice(0, 7));
	return from === to ? `For ${shortMonth(from, true, locale)}` : `For ${shortMonth(from, true, locale)} – ${shortMonth(to, true, locale)}`;
}

/** What is paid at a time and in which months, such as `€240.00 in Mar`. */
export function payment(line: Line, money: (cents: number) => string, locale?: string): string {
	const months = dueMonths(line).map((m) => shortMonth(`2000-${String(m).padStart(2, "0")}`, false, locale));
	return months.length ? `${money(paymentOf(line))} in ${months.join(", ")}` : `${money(paymentOf(line))}, month unknown`;
}

/** The labels of a budget line in a list: only what makes it different from a plain monthly cost. `paid` takes the place of the rhythm; null leaves out when it is paid. One-offs stand in a block of their own, so nothing says it here. */
export function lineTags(parent: HTMLElement, line: Line, locale?: string, paid?: string | null): void {
	if (line.owner) tag(parent, line.owner, "is-owner", "user");
	if (line.leeway && line.leeway !== "fixed") leewayTag(parent, line.leeway);
	if (paid !== null && line.every && !line.once) tag(parent, paid ?? rhythm(line, locale), "is-rhythm", "calendar-sync");
	if (paid !== null && line.covers) tag(parent, coversLabel(line.covers, locale), "is-rhythm", "calendar-range");
	if (line.stopped) tag(parent, `Stops ${atLabel(line.stopped, locale)}`, "is-stopped", "circle-stop");
}
