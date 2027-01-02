import { FileSystemAdapter, getLanguage, normalizePath, Notice, Plugin, TFile, TFolder } from "obsidian";
import { normalizeSettings, type FinanceSettings } from "./config.ts";
import {
	applyEventProperties,
	DEFAULT_STYLE,
	eventHeader,
	eventPath,
	eventSlug,
	markProcessed,
	PROFILE_PATH,
	styleFromProfile,
	type VaultStyle,
} from "./events.ts";
import {
	copyLines,
	dateKey,
	formatDelta,
	formatMoney,
	categoryOfKind,
	financeOf,
	kindInText,
	newTable,
	parseKind,
	isSplit,
	text as textOf,
	atLabel,
	laterWith,
	planLineChange,
	unusedName,
	linesFor,
	parseLines,
	parseMonth,
	sortSnapshots,
	stepOf,
	timeline,
	countedIn,
	toSnapshot,
	totalProperties,
	withTitle,
	writeLines,
	type Frontmatter,
	isSeries,
	toSeries,
	type BalanceSeries,
	type Kind,
	type Line,
	type Snapshot,
	type Status,
} from "./model.ts";
import { isBank, sortBankMonths, toBankMonth, type BankMonth } from "./bank.ts";
import { NewSnapshotModal } from "./modals.ts";
import { FinanceSettingTab } from "./settings.ts";
import { FINANCE_VIEW, FinanceView } from "./view.ts";

export interface NewSnapshot {
	kind: Kind;
	name: string;
	/** `YYYY-MM` for a budget, `YYYY-MM-DD` for a balance. */
	at: string;
	status: Status;
	/** Incomplete: it does not count in the totals over time. */
	partial?: boolean;
	/** The snapshot whose lines the new one starts with. */
	from: Snapshot | null;
	/** The lines themselves, instead of those of `from`. */
	lines?: Line[];
	/** False when the caller tells what was done. */
	notice?: boolean;
}

export default class MoneySnapshots extends Plugin {
	settings: FinanceSettings = normalizeSettings(undefined);
	style: VaultStyle = DEFAULT_STYLE;

	/** Every snapshot in the vault by path; null until the first read is done. */
	private index: Map<string, Snapshot> | null = null;
	/** Every balance series (`finance: series`) in the vault by path. */
	private seriesIndex = new Map<string, BalanceSeries>();
	/** Every bank month (`finance: bank`) in the vault by path. */
	private bankIndex = new Map<string, BankMonth>();
	private building: Promise<void> | null = null;

	async onload(): Promise<void> {
		this.settings = normalizeSettings(await this.loadData());
		this.registerView(FINANCE_VIEW, (leaf) => new FinanceView(leaf, this));
		this.addRibbonIcon("wallet", "Open Money Snapshots", () => void this.openCockpit());
		this.addCommand({ id: "open-cockpit", name: "Open cockpit", callback: () => void this.openCockpit() });
		this.addCommand({ id: "new-budget-snapshot", name: "New forecast", callback: () => this.openNew("budget") });
		this.addCommand({ id: "new-balance-snapshot", name: "New assets and debts snapshot", callback: () => this.openNew("balance") });
		this.addSettingTab(new FinanceSettingTab(this.app, this));
		this.watch();
	}

	onunload(): void {
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.timer = null;
		this.listeners.clear();
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.notify();
	}

	async onExternalSettingsChange(): Promise<void> {
		this.settings = normalizeSettings(await this.loadData());
		this.notify();
	}

	async openCockpit(kind?: Kind): Promise<void> {
		const { workspace } = this.app;
		const leaf = workspace.getLeavesOfType(FINANCE_VIEW)[0] ?? workspace.getLeaf("tab");
		await leaf.setViewState({ type: FINANCE_VIEW, active: true, state: kind ? { kind, overview: false } : {} });
		await workspace.revealLeaf(leaf);
	}

	openNew(kind: Kind, from?: Snapshot | null): void {
		// A new snapshot continues the timeline, not a scenario or an incomplete one.
		const all = timeline(this.snapshots(kind));
		new NewSnapshotModal(this.app, this, kind, from === undefined ? (all[all.length - 1] ?? null) : from).open();
	}

	async openNote(path: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (file instanceof TFile) await this.app.workspace.getLeaf("tab").openFile(file);
	}

	// --- Showing amounts ---

	get locale(): string | undefined {
		try {
			const language = getLanguage();
			return Intl.NumberFormat.supportedLocalesOf([language]).length ? language : undefined;
		} catch {
			return undefined;
		}
	}

	money(cents: number, whole = false): string {
		return formatMoney(cents, this.settings.currency, this.locale, whole);
	}

	delta(cents: number, whole = false): string {
		return formatDelta(cents, this.settings.currency, this.locale, whole);
	}

	// --- Reading ---

	/** True once every snapshot has been read. */
	get ready(): boolean {
		return this.index !== null;
	}

	/** The snapshots of one kind, in time order. */
	snapshots(kind: Kind): Snapshot[] {
		if (!this.index) return [];
		return sortSnapshots([...this.index.values()].filter((s) => s.kind === kind));
	}

	/** The balance series: one note per position with its balances on a row of dates. */
	series(): BalanceSeries[] {
		return [...this.seriesIndex.values()];
	}

	/** The bank months, in time order. */
	bankMonths(): BankMonth[] {
		return sortBankMonths([...this.bankIndex.values()]);
	}

	snapshotAt(path: string): Snapshot | null {
		return this.index?.get(path) ?? null;
	}

	private isSnapshot(file: TFile): boolean {
		if (file.extension !== "md") return false;
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		const finance = fm ? financeOf(fm) : undefined;
		return parseKind(finance) !== null || isSeries(finance) || isBank(finance);
	}

	private async readSeries(file: TFile, content?: string): Promise<BalanceSeries | null> {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (!fm || !isSeries(financeOf(fm))) return null;
		return toSeries(file.path, { ...fm }, content ?? (await this.app.vault.cachedRead(file)));
	}

	private async readBank(file: TFile, content?: string): Promise<BankMonth | null> {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (!fm || !isBank(fm.finance)) return null;
		return toBankMonth(file.path, { ...fm }, content ?? (await this.app.vault.cachedRead(file)));
	}

	private async read(file: TFile, content?: string): Promise<Snapshot | null> {
		const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
		if (!fm || parseKind(financeOf(fm)) === null) return null;
		return toSnapshot(file.path, { ...fm }, content ?? (await this.app.vault.cachedRead(file)));
	}

	private missed = false;

	private build(): Promise<void> {
		this.building ??= (async () => {
			await this.loadStyle();
			const index = new Map<string, Snapshot>();
			const seriesIndex = new Map<string, BalanceSeries>();
			const bankIndex = new Map<string, BankMonth>();
			for (const file of this.app.vault.getMarkdownFiles()) {
				if (!this.isSnapshot(file)) continue;
				try {
					const snapshot = await this.read(file);
					if (snapshot) index.set(file.path, snapshot);
					const series = await this.readSeries(file);
					if (series) seriesIndex.set(file.path, series);
					const bank = await this.readBank(file);
					if (bank) bankIndex.set(file.path, bank);
				} catch (error) {
					console.error(`Money Snapshots: could not read ${file.path}`, error);
				}
			}
			this.index = index;
			this.seriesIndex = seriesIndex;
			this.bankIndex = bankIndex;
			this.building = null;
			this.notify();
			// A note that changed while the notes were read is read again.
			if (this.missed) {
				this.missed = false;
				void this.build();
			}
		})();
		return this.building;
	}

	private async loadStyle(): Promise<void> {
		let toml: string | null = null;
		try {
			if (await this.app.vault.adapter.exists(PROFILE_PATH)) toml = await this.app.vault.adapter.read(PROFILE_PATH);
		} catch (error) {
			console.error("Money Snapshots: could not read the Bubble Vault profile", error);
		}
		this.style = styleFromProfile(toml);
	}

	// --- Watching ---

	private listeners = new Set<() => void>();
	private timer: number | null = null;

	/** Calls `listener` (debounced) when a snapshot or a setting changes; returns an unsubscribe. */
	onChange(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	private notify(): void {
		if (this.timer !== null) window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => {
			this.timer = null;
			for (const listener of this.listeners) listener();
		}, 80);
	}

	private watch(): void {
		this.registerEvent(
			this.app.metadataCache.on("changed", (file, data) => {
				if (this.building) this.missed = true;
				if (!this.index) return;
				const had = this.index.has(file.path) || this.seriesIndex.has(file.path) || this.bankIndex.has(file.path);
				if (!had && !this.isSnapshot(file)) return;
				void Promise.all([this.read(file, data), this.readSeries(file, data), this.readBank(file, data)]).then(([snapshot, series, bank]) => {
					if (!this.index) return;
					if (snapshot) this.index.set(file.path, snapshot);
					else this.index.delete(file.path);
					if (series) this.seriesIndex.set(file.path, series);
					else this.seriesIndex.delete(file.path);
					if (bank) this.bankIndex.set(file.path, bank);
					else this.bankIndex.delete(file.path);
					this.notify();
				});
			}),
		);
		this.registerEvent(
			this.app.vault.on("delete", (file) => {
				const series = this.seriesIndex.delete(file.path);
				const bank = this.bankIndex.delete(file.path);
				if (this.index?.delete(file.path) || series || bank) this.notify();
			}),
		);
		this.registerEvent(
			this.app.vault.on("rename", (file, oldPath) => {
				const series = this.seriesIndex.get(oldPath);
				if (series) {
					this.seriesIndex.delete(oldPath);
					this.seriesIndex.set(file.path, { ...series, path: file.path, points: series.points.map((p) => ({ ...p, path: file.path })) });
					this.notify();
				}
				const bank = this.bankIndex.get(oldPath);
				if (bank) {
					this.bankIndex.delete(oldPath);
					this.bankIndex.set(file.path, { ...bank, path: file.path });
					this.notify();
				}
				const old = this.index?.get(oldPath);
				if (!this.index || !old) return;
				this.index.delete(oldPath);
				this.index.set(file.path, { ...old, path: file.path });
				this.notify();
			}),
		);
		// The metadata cache is complete once the layout is ready and links are resolved.
		this.app.workspace.onLayoutReady(() => void this.build());
		this.registerEvent(
			this.app.metadataCache.on("resolved", () => {
				if (!this.index && !this.building) void this.build();
			}),
		);
	}

	// --- Writing ---

	/** Writes run one after the other, so quick edits never lose one another. */
	private writes: Promise<unknown> = Promise.resolve();

	private queue<T>(work: () => Promise<T>): Promise<T> {
		const run = this.writes.then(work);
		this.writes = run.catch(() => undefined);
		return run;
	}

	private async report(work: Promise<unknown>, done?: string, failed = "Nothing else was changed."): Promise<boolean> {
		try {
			await work;
			if (done) new Notice(done);
			return true;
		} catch (error) {
			console.error("Money Snapshots:", error);
			new Notice(`Money Snapshots: ${error instanceof Error ? error.message : "could not save."} ${failed}`);
			return false;
		}
	}

	private fileAt(path: string): TFile {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) throw new Error(`${path} no longer exists.`);
		return file;
	}

	/**
	 * Changes the lines of a snapshot: `change` gets the lines as the note has
	 * them now and returns the new ones. Only the table and the totals in the
	 * properties are rewritten.
	 */
	editLines(path: string, change: (lines: Line[]) => Line[], done?: string, failed?: string): Promise<boolean> {
		return this.report(
			this.queue(async () => {
				const file = this.fileAt(path);
				// The note's own text says what it is: the metadata cache may not have read a new note yet.
				const kind = kindInText(await this.app.vault.read(file));
				if (!kind) throw new Error(`${path} is not a snapshot.`);
				let lines: Line[] = [];
				const content = await this.app.vault.process(file, (text) => {
					lines = change(copyLines(parseLines(text).lines));
					return writeLines(text, kind, lines, this.style.activityHeading);
				});
				await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
					this.writeTotals(fm, kind, lines);
				});
				const old = this.index?.get(path);
				if (this.index && old) {
					const parsed = parseLines(content, kind);
					this.index.set(path, { ...old, lines: parsed.lines, problems: old.problems.filter((p) => p.startsWith("The property")).concat(parsed.problems) });
					this.notify();
				}
			}),
			done,
			failed,
		);
	}

	/** The totals in the properties: those of the snapshot's first month, without the lines that take no part in it. */
	private writeTotals(fm: Frontmatter, kind: Kind, lines: Line[]): void {
		const at = kind === "budget" ? parseMonth(textOf(fm.period)) : "";
		const counted = kind === "budget" ? countedIn(lines, at) : lines;
		for (const [key, value] of Object.entries(totalProperties(kind, counted, this.settings.categories))) fm[key] = value;
	}

	/** Changes one line in a snapshot and in the later forecasts that have the same line. */
	async changeFromHere(snapshot: Snapshot, line: Line, change: (line: Line) => Line, done: string): Promise<boolean> {
		return this.changeIn([snapshot, ...laterWith(snapshot, line, this.snapshots("budget"))], line, change, done, 1);
	}

	/** Changes a line from a month on: earlier months keep what they had, later forecasts follow as `planLineChange` says. True once the month itself is changed. */
	async changeFrom(line: Line, change: Partial<Line>, from: string): Promise<boolean> {
		await this.writes;
		const plan = planLineChange(this.snapshots("budget"), line.key, change, from, this.settings.categories, line);
		if (typeof plan === "string") {
			new Notice(plan);
			return false;
		}
		const name = (month: string) => atLabel(month, this.locale);
		const edit = (path: string, part: Partial<Line>, failed?: string) =>
			this.editLines(
				path,
				(lines) => {
					if (!lines.some((l) => l.key === line.key)) throw new Error(`"${line.label}" is no longer in the note.`);
					return lines.map((l) => (l.key === line.key ? { ...l, ...part } : l));
				},
				undefined,
				failed,
			);
		if (plan.create) {
			const path = await this.createSnapshot({ kind: "budget", name: unusedName(name(from), this.snapshots("budget")), at: from, status: "projection", from: null, lines: plan.create, notice: false });
			if (path === null) return false;
			// Until the new note is read, a next change would not find it and make another one.
			for (let n = 0; n < 40 && !this.index?.has(path); n++) await new Promise((done) => window.setTimeout(done, 50));
		} else if (!(await edit(plan.base.path, change))) return false;
		const all = plan.later.length;
		// The change itself is made, so the dialog closes: once more from there would take the rest for planned differently.
		for (const [index, one] of plan.later.entries())
			if (!(await edit(one.snapshot.path, one.change, `${line.label} was changed from ${name(from)}, but only in ${index} of ${all} later forecasts. Look at those from ${name(one.snapshot.at)} on.`))) return true;
		const start = plan.create ? from : plan.base.at;
		new Notice(`${change.label ?? line.label}: changed from ${name(start)}${all ? `, also in ${all} later ${all === 1 ? "forecast" : "forecasts"}` : ""}${plan.keeps ? `. ${name(plan.keeps)} keeps what it had.` : ""}`);
		return true;
	}

	/** A line as it is once every write before this moment is done. */
	async lineNow(snapshot: Snapshot, line: Line): Promise<Line> {
		await this.writes;
		return this.index?.get(snapshot.path)?.lines.find((l) => l.key === line.key) ?? line;
	}

	/** Gives a line the amount it has now in `snapshot`, with how often it is paid, in the later forecasts; the split goes along only when it has one. */
	async amountToLater(snapshot: Snapshot, line: Line): Promise<boolean> {
		const now = await this.lineNow(snapshot, line);
		const split = isSplit(now) && stepOf(now, this.settings.categories) !== "saving" ? { interest: now.interest, repayment: now.repayment } : {};
		// Without a rhythm the months it is paid in may be something of the user's own.
		const rhythm = (l: Line) => (now.every || l.every ? { every: now.every, due: now.due } : {});
		return this.changeIn(laterWith(snapshot, now, this.snapshots("budget")), now, (l) => ({ ...l, cents: now.cents, ...rhythm(l), ...split }), `${now.label}: ${this.money(now.cents)}`, 0);
	}

	/** Changes the line in each of `list`; `own` of them are the snapshot on screen itself. */
	private async changeIn(list: Snapshot[], line: Line, change: (line: Line) => Line, done: string, own: number): Promise<boolean> {
		const edit = (lines: Line[]) => lines.map((l) => (l.key === line.key && l.label === line.label ? change(l) : l));
		for (const [index, one] of list.entries())
			if (!(await this.editLines(one.path, edit, undefined, `${line.label} was changed in ${index} of ${list.length} forecasts.`))) return false;
		const later = list.length - own;
		new Notice(later ? `${done}, ${own ? "also " : ""}in ${later} later ${later === 1 ? "forecast" : "forecasts"}` : done);
		return true;
	}

	/** Makes `snapshot` the forecast that counts from its month; any other complete one for that month becomes a scenario. */
	makeForecast(snapshot: Snapshot): Promise<boolean> {
		const status = (path: string, to: Status) => this.app.fileManager.processFrontMatter(this.fileAt(path), (fm: Frontmatter) => void (fm.status = to));
		return this.report(
			this.queue(async () => {
				await status(snapshot.path, "projection");
				const others = this.snapshots("budget").filter((s) => s.at === snapshot.at && s.status === "projection" && !s.partial && s.path !== snapshot.path);
				for (const other of others) await status(other.path, "scenario");
			}),
			`${snapshot.name} is now the forecast`,
			"Look at the forecasts of this month: not every one was changed.",
		);
	}

	/** Changes a snapshot's name, month or date, status and whether it is incomplete. */
	editMeta(snapshot: Snapshot, meta: { name: string; at: string; status: Status; partial: boolean }): Promise<boolean> {
		return this.report(
			this.queue(async () => {
				const file = this.fileAt(snapshot.path);
				// The name is the note's title; a `name` property is used only by a note that has one or has no title.
				let titled = false;
				const lines = parseLines(await this.app.vault.read(file), snapshot.kind).lines;
				if (this.app.metadataCache.getFileCache(file)?.frontmatter?.name === undefined)
					await this.app.vault.process(file, (text) => {
						const next = withTitle(text, meta.name);
						titled = next !== null;
						return next ?? text;
					});
				await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
					if (!titled) fm.name = meta.name;
					fm[snapshot.kind === "budget" ? "period" : "date"] = meta.at;
					fm.status = meta.status;
					if (meta.partial) fm.partial = true;
					else delete fm.partial;
					// Another first month can have other lines that take part.
					if (snapshot.kind === "budget" && meta.at !== snapshot.at) this.writeTotals(fm, snapshot.kind, lines);
				});
			}),
			`${meta.name}: saved`,
		);
	}

	/** Creates the note of a new snapshot, with the lines of `from` when given, and returns its path. */
	async createSnapshot(add: NewSnapshot): Promise<string | null> {
		let created: string | null = null;
		await this.report(
			this.queue(async () => {
				const today = dateKey(new Date());
				const folder = this.settings.folders[add.kind];
				// As the source is now: it may have been changed since the dialog opened.
				const from = add.from && (this.index?.get(add.from.path) ?? add.from);
				const lines = add.lines ?? (from ? linesFor(from, add.at) : []);
				const table = newTable(add.kind, lines);
				const name = eventSlug(today, this.settings.prefixes[add.kind], add.name);
				let path = normalizePath(eventPath(folder, name));
				// A forecast made for a change has no name to choose, and a month in another script leaves little in a file name.
				if (add.lines) for (let n = 2; this.app.vault.getAbstractFileByPath(path); n++) path = normalizePath(eventPath(folder, `${name}-${n}`));
				const pkg = path.slice(0, path.lastIndexOf("/"));
				const body = `\n${eventHeader(this.style, add.name, folder, pkg, this.basePath(), this.eventStatus())}\n${table}\n`;
				if (this.app.vault.getAbstractFileByPath(path)) throw new Error(`${path} already exists; choose another name.`);
				await this.ensureFolder(path.slice(0, path.lastIndexOf("/")));
				const file = await this.app.vault.create(path, body);
				try {
					await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
						fm.finance = add.kind;
						fm[add.kind === "budget" ? "period" : "date"] = add.at;
						fm.status = add.status;
						if (add.partial) fm.partial = true;
						this.writeTotals(fm, add.kind, lines);
						applyEventProperties(fm, this.style, categoryOfKind(add.kind), today);
						markProcessed(fm, folder, today);
					});
				} catch (error) {
					await this.app.fileManager.trashFile(file).catch(() => undefined);
					throw error;
				}
				created = path;
			}),
			add.notice === false ? undefined : `${add.name}: created`,
		);
		return created;
	}

	/** The vault's folder on disk, for the Finder button; null on mobile. */
	private basePath(): string | null {
		const adapter = this.app.vault.adapter;
		return adapter instanceof FileSystemAdapter ? adapter.getBasePath() : null;
	}

	/** The status embed under an event's owner: from the profile, else Bubble Vault's status base when the vault has it. */
	private eventStatus(): string {
		if (this.style.eventStatus) return this.style.eventStatus;
		return this.app.vault.getFiles().some((f) => f.name === "vault-event-status.base") ? "vault-event-status.base#Wiki status" : "";
	}

	private async ensureFolder(folder: string): Promise<void> {
		if (!folder || folder === "/") return;
		let path = "";
		for (const part of folder.split("/")) {
			path = path ? `${path}/${part}` : part;
			const existing = this.app.vault.getAbstractFileByPath(path);
			if (existing instanceof TFolder) continue;
			if (existing) throw new Error(`${path} is a file, not a folder.`);
			try {
				await this.app.vault.createFolder(path);
			} catch (error) {
				if (!(this.app.vault.getAbstractFileByPath(path) instanceof TFolder)) throw error;
			}
		}
	}
}
