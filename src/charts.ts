// The two charts, drawn as plain SVG in the theme's colours. Colours come from
// classes in styles.css; this file only sets geometry.

import { roleOf, type CategoryRule } from "./model.ts";

export interface Segment {
	label: string;
	cents: number;
	/** A colour class from `colourClass`. */
	colour: string;
}

export interface Bar {
	/** Under the bar; empty for no label. */
	tick: string;
	segments: Segment[];
	/** Drawn as a line across the bar: the income the segments are paid from. */
	marker: number;
	/** Drawn lighter: a projection. */
	light: boolean;
	tip: (el: HTMLElement) => void;
	/** What a click on the bar opens. */
	run?: () => void;
}

export interface LinePoint {
	/** Days since some fixed day; only distances matter. */
	x: number;
	tick: string;
	values: number[];
	light: boolean;
	/** The line does not run from the point before to this one: something is missing in between. */
	gap?: boolean;
	tip: (el: HTMLElement) => void;
}

export interface Series {
	label: string;
	colour: string;
}

const COLOURS = 7;

/** The colour class for place `index` in a fixed order; places past the palette and unknown ones share the muted "other" colour. */
export function colourClass(index: number): string {
	return index >= 0 && index < COLOURS ? `fm-c${index}` : "fm-c-other";
}

/** The colour of a budget category: its place among the expense categories; savings share one colour. */
export function categoryColour(category: string, rules: CategoryRule[]): string {
	if (roleOf(category, rules) === "savings") return "fm-c-savings";
	return colourClass(rules.filter((r) => r.role === "expense").findIndex((r) => r.name.toLowerCase() === category.trim().toLowerCase()));
}

/** As wide as there is room, so the words keep their size in a small panel and on a phone. */
const fitted = (wrap: HTMLElement): number => Math.min(720, Math.max(280, (wrap.clientWidth || 720) - 24));

/** A round step that gives about `count` steps up to `max`. */
export function niceStep(max: number, count = 4): number {
	if (max <= 0) return 1;
	const rough = max / count;
	const power = Math.pow(10, Math.floor(Math.log10(rough)));
	const unit = rough / power;
	return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) * power;
}

interface Tip {
	show(event: MouseEvent, build: (el: HTMLElement) => void): void;
	hide(): void;
}

function tooltip(wrap: HTMLElement): Tip {
	const el = wrap.createDiv({ cls: "fm-tip" });
	return {
		show(event, build) {
			el.empty();
			build(el);
			const box = wrap.getBoundingClientRect();
			const x = event.clientX - box.left;
			el.setCssProps({ "--fm-tip-x": `${x}px`, "--fm-tip-y": `${event.clientY - box.top}px` });
			el.toggleClass("is-left", x > box.width / 2);
			el.addClass("is-visible");
		},
		hide() {
			el.removeClass("is-visible");
		},
	};
}

/** A row in a tooltip: a swatch, a label and a value. */
export function tipRow(el: HTMLElement, label: string, value: string, colour?: string): void {
	const row = el.createDiv({ cls: "fm-tip-row" });
	if (colour) row.createSpan({ cls: ["fm-swatch", colour] });
	row.createSpan({ cls: "fm-tip-label", text: label });
	row.createSpan({ cls: "fm-tip-value", text: value });
}

function grid(svg: SVGSVGElement, min: number, max: number, y: (v: number) => number, left: number, right: number, money: (cents: number) => string): void {
	const step = niceStep(max - min);
	const g = svg.createSvg("g", { cls: "fm-grid" });
	for (let v = Math.ceil(min / step) * step; v <= max + step / 1000; v += step) {
		g.createSvg("line", { attr: { x1: left, x2: right, y1: y(v), y2: y(v) }, cls: v === 0 ? "is-zero" : [] });
		g.createSvg("text", { attr: { x: left - 8, y: y(v) + 4, "text-anchor": "end" } }).textContent = money(Math.round(v));
	}
}

/** Stacked bars, one per month, with the income as a line across each bar. With `fit` they share the width there is. */
export function stackedBars(parent: HTMLElement, bars: Bar[], money: (cents: number) => string, label: string, fit = false): void {
	const wrap = parent.createDiv({ cls: "fm-chart" });
	const tip = tooltip(wrap);
	const left = 64;
	const slot = fit ? (fitted(wrap) - left - 12) / Math.max(1, bars.length) : bars.length > 18 ? 30 : 46;
	const top = 12;
	const bottom = 26;
	const height = 240;
	const width = fit ? fitted(wrap) : Math.max(520, left + bars.length * slot + 12);
	// Up to a year fits the width; more months scroll sideways.
	const svg = wrap.createSvg("svg", { attr: { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": label, preserveAspectRatio: "xMinYMid meet" }, cls: !fit && bars.length > 14 ? "is-wide" : [] });
	svg.setCssProps({ "--fm-chart-width": `${width}px` });
	const max = Math.max(1, ...bars.map((b) => Math.max(b.marker, b.segments.reduce((sum, s) => sum + Math.max(0, s.cents), 0))));
	const step = niceStep(max);
	const topValue = Math.ceil(max / step) * step;
	const y = (v: number) => top + (height - top - bottom) * (1 - v / topValue);
	grid(svg, 0, topValue, y, left, width - 8, money);
	const barWidth = Math.min(30, slot - (fit ? slot / 3 : 12));
	for (const [index, bar] of bars.entries()) {
		const x = left + index * slot + (slot - barWidth) / 2;
		const g = svg.createSvg("g", { cls: bar.light ? ["fm-bar", "is-light"] : "fm-bar" });
		let base = 0;
		for (const segment of bar.segments) {
			if (segment.cents <= 0) continue;
			const y0 = y(base);
			const y1 = y(base + segment.cents);
			base += segment.cents;
			// A 2px gap in the surface colour separates the segments.
			const h = Math.max(1, y0 - y1 - 2);
			g.createSvg("rect", { attr: { x, y: y0 - h, width: barWidth, height: h, rx: 2 }, cls: segment.colour });
		}
		const over = Math.min(5, (slot - barWidth) / 2 - 1);
		if (bar.marker > 0) g.createSvg("line", { attr: { x1: x - over, x2: x + barWidth + over, y1: y(bar.marker), y2: y(bar.marker) }, cls: "fm-marker" });
		// Names that would touch: every other one.
		if (bar.tick && !(fit && slot < 30 && index % 2)) svg.createSvg("text", { attr: { x: x + barWidth / 2, y: height - 8, "text-anchor": "middle" }, cls: "fm-tick" }).textContent = bar.tick;
		const hit = svg.createSvg("rect", { attr: { x: left + index * slot, y: top, width: slot, height: height - top - bottom }, cls: bar.run ? ["fm-hit", "is-link"] : "fm-hit" });
		if (bar.run) hit.addEventListener("click", bar.run);
		hit.addEventListener("mousemove", (event) => tip.show(event, bar.tip));
		hit.addEventListener("mouseleave", () => tip.hide());
	}
}

/** Lines through dated points, spaced by time, with the name of each line at its end. */
export function lineChart(parent: HTMLElement, points: LinePoint[], series: Series[], money: (cents: number) => string, label: string): void {
	const wrap = parent.createDiv({ cls: "fm-chart" });
	const tip = tooltip(wrap);
	const left = 72;
	// Room for the names at the line ends.
	const right = series.some((s) => s.label) ? 96 : 24;
	const top = 14;
	const bottom = 26;
	const height = 240;
	const width = fitted(wrap);
	const svg = wrap.createSvg("svg", { attr: { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": label, preserveAspectRatio: "xMinYMid meet" } });
	svg.setCssProps({ "--fm-chart-width": `${width}px` });
	const all = points.flatMap((p) => p.values);
	const max = Math.max(1, ...all);
	const min = Math.min(0, ...all);
	const step = niceStep(max - min);
	const topValue = Math.ceil(max / step) * step;
	const bottomValue = Math.floor(min / step) * step;
	const y = (v: number) => top + (height - top - bottom) * (1 - (v - bottomValue) / (topValue - bottomValue || 1));
	const x0 = points[0]?.x ?? 0;
	const span = (points[points.length - 1]?.x ?? 0) - x0;
	const x = (v: number) => (span > 0 ? left + ((width - left - right) * (v - x0)) / span : (left + width - right) / 2);
	grid(svg, bottomValue, topValue, y, left, width - right, money);
	for (const [s, info] of series.entries()) {
		const g = svg.createSvg("g", { cls: ["fm-line", info.colour] });
		if (points.length > 1) g.createSvg("path", { attr: { d: points.map((p, i) => `${i && !p.gap ? "L" : "M"}${x(p.x).toFixed(1)} ${y(p.values[s]).toFixed(1)}` ).join(" ") } });
		// Many dots next to each other would only break the line up.
		for (const p of points) if (points.length <= 24 || p.light) g.createSvg("circle", { attr: { cx: x(p.x), cy: y(p.values[s]), r: 4 }, cls: p.light ? "is-light" : [] });
	}
	// The names at the line ends, pushed apart where they would overlap.
	const last = points[points.length - 1];
	if (last) {
		const labels = series.map((info, s) => ({ info, y: y(last.values[s]) })).sort((a, b) => a.y - b.y);
		for (let i = 1; i < labels.length; i++) if (labels[i].y - labels[i - 1].y < 14) labels[i].y = labels[i - 1].y + 14;
		for (const item of labels) svg.createSvg("text", { attr: { x: x(last.x) + 10, y: item.y + 4 }, cls: "fm-end-label" }).textContent = item.info.label;
	}
	let lastTick = -Infinity;
	for (const [index, p] of points.entries()) {
		const px = x(p.x);
		if (p.tick && px - lastTick > 56) {
			svg.createSvg("text", { attr: { x: px, y: height - 8, "text-anchor": "middle" }, cls: "fm-tick" }).textContent = p.tick;
			lastTick = px;
		}
		const from = index === 0 ? left - 12 : (x(points[index - 1].x) + px) / 2;
		const to = index === points.length - 1 ? width - right + 12 : (px + x(points[index + 1].x)) / 2;
		const hit = svg.createSvg("rect", { attr: { x: from, y: top, width: Math.max(1, to - from), height: height - top - bottom }, cls: "fm-hit" });
		hit.addEventListener("mousemove", (event) => tip.show(event, p.tip));
		hit.addEventListener("mouseleave", () => tip.hide());
	}
}

/** A legend: a swatch and a name per entry. */
export function legend(parent: HTMLElement, entries: { label: string; colour: string; shape?: "line" | "light" }[]): void {
	const el = parent.createDiv({ cls: "fm-legend" });
	for (const entry of entries) {
		const item = el.createSpan({ cls: "fm-legend-item" });
		item.createSpan({ cls: ["fm-swatch", entry.colour, entry.shape ? `is-${entry.shape}` : ""] });
		item.createSpan({ text: entry.label });
	}
}

export interface StepLine {
	colour: string;
	/** From one month to the next change, as places on the axis; the last one runs to its `end`. */
	steps: { start: number; end: number; cents: number; light: boolean; tip: (el: HTMLElement) => void }[];
}

/** Amounts that hold until they change, as horizontal stretches; `ticks` are places on the axis with their text. */
export function stepChart(parent: HTMLElement, lines: StepLine[], length: number, ticks: { at: number; text: string }[], money: (cents: number) => string, label: string): void {
	const wrap = parent.createDiv({ cls: "fm-chart" });
	const tip = tooltip(wrap);
	const [left, right, top, bottom, height] = [64, 12, 12, 26, 200];
	// As wide as there is room, so the words keep their size on a phone.
	const width = Math.min(640, Math.max(280, (wrap.clientWidth || 672) - 32));
	const svg = wrap.createSvg("svg", { attr: { viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": label, preserveAspectRatio: "xMinYMid meet" } });
	svg.setCssProps({ "--fm-chart-width": `${width}px` });
	const all = lines.flatMap((l) => l.steps.map((s) => s.cents));
	const max = Math.max(1, ...all);
	const min = Math.min(0, ...all);
	const step = niceStep(max - min);
	const topValue = Math.ceil(max / step) * step;
	const bottomValue = Math.floor(min / step) * step;
	const y = (v: number) => top + (height - top - bottom) * (1 - (v - bottomValue) / (topValue - bottomValue || 1));
	const x = (v: number) => left + ((width - left - right) * v) / Math.max(1, length);
	grid(svg, bottomValue, topValue, y, left, width - right, money);
	let lastTick = -Infinity;
	for (const tick of ticks) {
		if (x(tick.at) - lastTick < 44) continue;
		lastTick = x(tick.at);
		svg.createSvg("text", { attr: { x: lastTick, y: height - 8, "text-anchor": "middle" }, cls: "fm-tick" }).textContent = tick.text;
	}
	for (const line of lines) {
		const g = svg.createSvg("g", { cls: ["fm-steps-line", line.colour] });
		for (const [i, s] of line.steps.entries()) {
			const before = line.steps[i - 1];
			if (before) g.createSvg("line", { attr: { x1: x(s.start), x2: x(s.start), y1: y(before.cents), y2: y(s.cents) } });
			g.createSvg("line", { attr: { x1: x(s.start), x2: x(s.end), y1: y(s.cents), y2: y(s.cents) }, cls: s.light ? "is-light" : [] });
			const hit = svg.createSvg("rect", { attr: { x: x(s.start), y: y(s.cents) - 10, width: Math.max(4, x(s.end) - x(s.start)), height: 20 }, cls: "fm-hit" });
			hit.addEventListener("mousemove", (event) => tip.show(event, s.tip));
			hit.addEventListener("mouseleave", () => tip.hide());
		}
	}
}
