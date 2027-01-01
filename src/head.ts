import { setIcon } from "obsidian";

/** A month as a title: not every language writes it with a capital. */
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The top of a screen: what it is about at the left, what can be chosen and done at the right. */
export function screenHead(parent: HTMLElement, title: string, sub = ""): { title: HTMLElement; line: HTMLElement; tools: HTMLElement } {
	const head = parent.createDiv({ cls: "fm-head" });
	const words = head.createDiv({ cls: "fm-head-words" });
	const line = words.createDiv({ cls: "fm-head-line" });
	const h2 = line.createEl("h2", { cls: "fm-title", text: title, attr: { tabindex: "-1" } });
	if (sub) words.createDiv({ cls: "fm-muted", text: sub });
	return { title: h2, line, tools: head.createDiv({ cls: "fm-tools" }) };
}

export interface Choice<T extends string> {
	id: T;
	label: string;
	icon?: string;
	hint?: string;
	count?: number;
}

/** One of a few ways to look at the same thing. */
export function switcher<T extends string>(parent: HTMLElement, name: string, choices: Choice<T>[], chosen: T, pick: (id: T) => void): void {
	const group = parent.createDiv({ cls: "fm-screens", attr: { role: "group", "aria-label": name } });
	for (const { id, label, icon, hint, count } of choices) {
		const active = id === chosen;
		const button = group.createEl("button", { cls: ["fm-screen", active ? "is-active" : ""], attr: { type: "button", "aria-pressed": String(active), "data-hold": `${name} ${id}`, ...(hint ? { title: hint } : {}) } });
		if (icon) setIcon(button.createSpan({ cls: "fm-screen-icon", attr: { "aria-hidden": "true" } }), icon);
		button.createSpan({ text: label });
		if (count !== undefined) button.createSpan({ cls: "fm-count", text: String(count) });
		button.addEventListener("click", () => pick(id));
	}
}

/** A button with only an icon; its name shows on hover. */
export function iconButton(parent: HTMLElement, label: string, icon: string, run: (() => void) | null): void {
	const button = parent.createEl("button", { cls: "fm-icon-button", attr: { type: "button", "aria-label": label, "data-hold": label } });
	setIcon(button, icon);
	button.disabled = run === null;
	if (run) button.addEventListener("click", run);
}

/** The one before and the one after; null where there is none. */
export function stepper(parent: HTMLElement, unit: string, before: (() => void) | null, after: (() => void) | null): void {
	const group = parent.createDiv({ cls: "fm-stepper" });
	iconButton(group, `Previous ${unit}`, "chevron-left", before);
	iconButton(group, `Next ${unit}`, "chevron-right", after);
}

export function chip(parent: HTMLElement, label: string, icon: string, run: () => void): HTMLElement {
	const button = parent.createEl("button", { cls: "fm-chip", attr: { type: "button" } });
	setIcon(button.createSpan(), icon);
	button.createSpan({ text: label });
	button.addEventListener("click", run);
	return button;
}
