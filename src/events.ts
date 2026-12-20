// Snapshots as Bubble Vault events
// (https://github.com/viggomeesters/obsidian-bubble-vault): a dated package
// `<folder>/YYYYMMDD-<name>/YYYYMMDD-<name>.md` with the event properties,
// title, navigation buttons and owner block that Bubble Vault writes for a new
// event, so the note looks like every other event in the vault. A snapshot is
// always such an event package, with or without a Bubble Vault profile.
import { slug, type Frontmatter } from "./model.ts";

/** What the plugin takes from a Bubble Vault profile. */
export interface VaultStyle {
	/** True when the vault has a Bubble Vault profile. */
	profile: boolean;
	back: string;
	finder: boolean;
	eventCssclasses: string[];
	activityContract: string;
	/** The embed under an event's owner, such as `vault-event-status.base#Wiki status`; empty for none. */
	eventStatus: string;
	/** The heading of the Activity section, which stays the last section of a note. */
	activityHeading: string;
}

export const DEFAULT_STYLE: VaultStyle = {
	profile: false,
	back: "Back",
	finder: true,
	eventCssclasses: ["vault-navigation", "vault-dashboard", "vault-event", "vault-event-v1-1", "vault-event-compact"],
	activityContract: "provenance-v1",
	eventStatus: "",
	activityHeading: "Activity",
};

/** Where Bubble Vault keeps the vault profile. */
export const PROFILE_PATH = ".bubble-vault/profile.toml";

/** The source label on notes this plugin creates. */
export const SOURCE = "Money Snapshots";

const STRING = /^([A-Za-z_]+)\s*=\s*"([^"\\]*)"/;
const LIST = /^([A-Za-z_]+)\s*=\s*\[([^\]]*)\]/;

/**
 * The style from a Bubble Vault profile. Only one-line `key = "value"` and
 * `key = ["a", "b"]` are read; anything else keeps the default.
 */
export function styleFromProfile(toml: string | null): VaultStyle {
	const style: VaultStyle = { ...DEFAULT_STYLE, eventCssclasses: [...DEFAULT_STYLE.eventCssclasses] };
	if (toml === null) return style;
	style.profile = true;
	let table = "";
	for (const raw of toml.split(/\r?\n/)) {
		const line = raw.trim();
		const header = /^\[([^\]]+)\]/.exec(line);
		if (header) {
			table = header[1].trim();
			continue;
		}
		const list = LIST.exec(line);
		if (list && table === "templates" && list[1] === "event_cssclasses") {
			const items = [...list[2].matchAll(/"([^"\\]*)"/g)].map((m) => m[1].trim()).filter(Boolean);
			if (items.length) style.eventCssclasses = items;
			continue;
		}
		const pair = STRING.exec(line);
		if (!pair) continue;
		const key = pair[1];
		const value = pair[2].trim();
		// eslint-disable-next-line no-control-regex -- control characters would break a callout
		if (/[\u0000-\u001f[\]|]/.test(value)) continue;
		if (table === "templates" && key === "event_status") style.eventStatus = value;
		if (!value) continue;
		if (table === "activity" && key === "heading") style.activityHeading = value;
		else if (table === "layout" && key === "back") style.back = value;
		else if (table === "layout" && key === "finder") style.finder = value !== "off";
		else if (table === "templates" && key === "activity_contract") style.activityContract = value;
	}
	return style;
}

/** A folder path without slashes around it. */
export function cleanFolder(folder: string): string {
	return folder
		.split("/")
		.map((p) => p.trim())
		.filter(Boolean)
		.join("/");
}

/** `20261214-budget-december-2026`: the day it was made, a prefix and the snapshot's name. */
export function eventSlug(created: string, prefix: string, name: string): string {
	const parts = [slug(prefix), slug(name)].filter(Boolean);
	return `${created.replace(/-/g, "")}-${parts.join("-") || "snapshot"}`;
}

/** The note of a snapshot as an event package inside `folder`. */
export function eventPath(folder: string, eventName: string): string {
	const clean = cleanFolder(folder);
	return `${clean ? `${clean}/` : ""}${eventName}/${eventName}.md`;
}

/** A `file://` URL for a folder inside the vault, encoded as Bubble Vault's `finder_url` does. */
export function finderUrl(base: string, folder: string): string {
	// A Windows path (`C:\\Users\\…`) becomes `/C:/Users/…`.
	const root = base.replace(/\\/g, "/").replace(/\/+$/, "");
	const full = `${/^[A-Za-z]:/.test(root) ? "/" : ""}${root}/${folder}`;
	const codes: Record<string, string> = { " ": "%20", "%": "%25", "#": "%23", "?": "%3F", "(": "%28", ")": "%29" };
	return `file://${[...full].map((c) => codes[c] ?? c).join("")}`;
}

/** The folder note an event in `folder` goes back to. */
export function backTarget(folder: string): string {
	const clean = cleanFolder(folder);
	const name = clean.split("/").pop() ?? clean;
	return clean ? `${clean}/${name}` : name;
}

/**
 * The title, navigation buttons and owner block of a snapshot event in
 * package `pkg` inside `folder`. `base` is the vault's folder on disk (null on
 * mobile: no Finder button).
 */
export function eventHeader(style: VaultStyle, title: string, folder: string, pkg: string, base: string | null, status: string): string {
	const back = backTarget(folder);
	const owner = back.split("/").pop() ?? back;
	// At the top of the vault there is no folder note to go back to or to own the event.
	if (!back) return `# ${title}\n`;
	let out = `# ${title}\n\n> [!navigation|shortcuts]\n> - [[${back}|${style.back}]]\n`;
	if (style.finder && base !== null) out += `> - [Finder](${finderUrl(base, pkg)})\n`;
	out += `\n> [!event-owner]\n> **[[${owner}]]**\n`;
	if (status) out += `>\n> ![[${status}]]\n`;
	return out;
}

/** The event properties: `type` and `category` are fixed, the rest is set only where missing; `cssclasses` gains the missing classes. */
export function applyEventProperties(fm: Frontmatter, style: VaultStyle, category: string, created: string): void {
	// A record is an event, and the plugin knows it by its category.
	fm.type = "event";
	fm.category = category;
	if (fm.created === undefined) fm.created = created;
	if (fm.event_date === undefined) fm.event_date = created;
	if (fm.source === undefined) fm.source = SOURCE;
	const classes = Array.isArray(fm.cssclasses) ? fm.cssclasses.filter((c): c is string => typeof c === "string") : typeof fm.cssclasses === "string" ? [fm.cssclasses] : [];
	for (const c of style.eventCssclasses) if (!classes.includes(c)) classes.push(c);
	fm.cssclasses = classes;
	if (fm.activity_contract === undefined) fm.activity_contract = style.activityContract;
}

/** Marks the snapshot as processed into the dossier that `folder` belongs to: the dashboard already shows it. */
export function markProcessed(fm: Frontmatter, folder: string, today: string): void {
	const owner = backTarget(folder).split("/").pop() ?? "";
	if (!owner) return;
	fm.wiki_status = "processed";
	fm.wiki_processed_on = today;
	fm.wiki_target = `[[${owner}]]`;
}
