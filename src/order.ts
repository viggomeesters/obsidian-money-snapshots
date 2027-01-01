// The order of the lines of a category, free of Obsidian: what belongs together
// stands together, and every month looks the same whatever the order in the note.
import { shortName, type CompareRow, type Line, type Snapshot } from "./model.ts";

/** What comes first, by the first word of a type; the words on one row are the same thing. Everything else follows by name. */
const FIRST: string[][] = [
	["salary", "salaris", "wage", "wages", "loon"],
	["mortgage", "hypotheek"],
	["rent", "huur"],
	["loan", "lening"],
	["energy", "energie", "electricity", "stroom", "elektriciteit"],
	["gas"],
	["heating", "stadsverwarming", "warmte"],
	["water"],
	["internet"],
	["mobile", "mobiel", "phone", "telefoon"],
	["tax", "taxes", "belasting", "belastingen"],
	["insurance", "verzekering", "verzekeringen"],
	["upkeep", "maintenance", "onderhoud"],
	["depreciation", "afschrijving"],
];

/** What a type can also end in or hold: `Home insurance`, `Zorgverzekering`, `Property tax`. */
const ENDS = ["tax", "insurance", "belasting", "verzekering", "verzekeringen"];

function rankOf(type: string): number {
	const words = type.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
	const first = FIRST.findIndex((same) => same.includes(words[0] ?? ""));
	if (first >= 0) return first;
	const end = ENDS.find((e) => words.some((w) => w === e || (e.length > 3 && w.endsWith(e))));
	return end ? FIRST.findIndex((same) => same.includes(end)) : FIRST.length;
}

const compare = (a: string, b: string): number => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

/** The homes in the order in which the notes first name them. */
export function homesOf(lines: Line[]): string[] {
	return [...new Set(lines.map((l) => (l.unit ?? "").toLowerCase()).filter(Boolean))];
}

/**
 * Lines by type, then by person, provider and name. Types that start with the
 * same word, such as a refund per home, stand together in the order of `homes`.
 */
export function inOrder(lines: Line[], homes: string[] = homesOf(lines)): Line[] {
	const keyed = lines.map((line) => {
		const type = (line.sort || shortName(line)).trim();
		const word = /[\p{L}\p{N}]+/u.exec(type)?.[0].toLowerCase() ?? "";
		const rank = rankOf(type);
		const home = homes.indexOf((line.unit ?? "").toLowerCase());
		// Words for the same thing are one group.
		return { line, type, rank, word: rank < FIRST.length ? "" : word, home: home < 0 ? homes.length : home };
	});
	keyed.sort(
		(a, b) =>
			a.rank - b.rank ||
			compare(a.word, b.word) ||
			a.home - b.home ||
			compare(a.type, b.type) ||
			compare(a.line.owner, b.line.owner) ||
			compare(a.line.provider || shortName(a.line), b.line.provider || shortName(b.line)) ||
			compare(shortName(a.line), shortName(b.line)) ||
			compare(a.line.key, b.line.key),
	);
	return keyed.map((k) => k.line);
}

/** The rows of snapshots side by side, each in the place of its latest line. */
export function rowsInOrder(rows: CompareRow[], snapshots: Snapshot[], homes: string[]): CompareRow[] {
	const byKey = new Map(rows.map((r) => [r.key, r]));
	const latest = new Map(snapshots.flatMap((s) => s.lines).map((l) => [l.key, l]));
	return inOrder([...latest.values()], homes).flatMap((l) => byKey.get(l.key) ?? []);
}
