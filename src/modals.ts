import { Modal, Notice, Setting, type App } from "obsidian";
import { atLabel, budgetFor, changesByMonth, cleanCell, dateKey, isDate, isMonth, KIND_INFO, EVERIES, EVERY_LABEL, parseDue, parseEvery, type Every, LEEWAY_LABEL, LEEWAYS, linesFor, newKey, nextMonth, parseAmount, parseCovers, parseLeeway, parseMonth, parseStatus, storeAmount, type Kind, type Leeway, type Line, type PositionType, type Snapshot, type Status, unusedName } from "./model.ts";
import type MoneySnapshots from "./main.ts";

function onEnter(input: HTMLInputElement, run: () => void): void {
	input.addEventListener("keydown", (event) => {
		if (event.key === "Enter" && !event.isComposing) {
			event.preventDefault();
			run();
		}
	});
}

/** A new snapshot, or the name, time and status of an existing one. */
export class NewSnapshotModal extends Modal {
	private name: string;
	private at: string;
	private status: Status;
	private partial = false;
	private copy = true;
	/** True until the name is typed by hand: it then follows the month or date. */
	private autoName = true;
	private nameInput: HTMLInputElement | null = null;
	private copySetting: Setting | null = null;

	constructor(
		app: App,
		private readonly plugin: MoneySnapshots,
		private readonly kind: Kind,
		/** New: the snapshot to copy the lines from. Edit: the snapshot itself. */
		private readonly from: Snapshot | null,
		private readonly edit = false,
		private readonly onCreated?: (path: string) => void,
		/** New: the month to start with. */
		at?: string,
		/** New: a scenario of the month instead of its forecast. */
		scenario = false,
	) {
		super(app);
		const today = dateKey(new Date());
		if (edit && from) {
			this.name = from.name;
			this.at = from.at;
			this.status = from.status;
			this.partial = from.partial;
			this.autoName = false;
		} else {
			const month = today.slice(0, 7);
			// A new budget starts the month after the one it copies, when that is still ahead.
			this.at = at ? at : kind === "budget" ? (from && from.at >= month ? nextMonth(from.at) : month) : today;
			this.status = kind === "balance" ? "actual" : scenario ? "scenario" : "projection";
			this.name = this.suggest();
		}
	}

	/** The month or date as a name; a scenario says so, and a second one gets a number. */
	private suggest(): string {
		return unusedName(`${atLabel(this.at, this.plugin.locale)}${this.status === "scenario" ? " scenario" : ""}`, this.plugin.snapshots(this.kind));
	}

	private rename(): void {
		if (!this.autoName || !(this.kind === "budget" ? isMonth(this.at) : isDate(this.at))) return;
		this.name = this.suggest();
		if (this.nameInput) this.nameInput.value = this.name;
	}

	onOpen(): void {
		this.modalEl.addClass("fm-modal");
		const word = this.kind === "balance" ? "assets and debts snapshot" : this.status === "scenario" ? "scenario" : "forecast";
		this.setTitle(this.edit ? (this.kind === "budget" ? "Edit month" : "Edit snapshot") : `New ${word}`);
		const { contentEl } = this;
		const budget = this.kind === "budget";
		new Setting(contentEl)
			.setName(budget ? "Month" : "Date")
			.setDesc(budget ? "A forecast also carries on in the months after it, until a next one starts." : "The day these balances were read.")
			.addText((text) => {
				text.inputEl.type = budget ? "month" : "date";
				text.setValue(this.at).onChange((value) => {
					this.at = value.trim();
					this.rename();
					this.describeCopy();
				});
				onEnter(text.inputEl, () => void this.submit());
			});
		new Setting(contentEl)
			.setName("Name")
			.setDesc("Say what makes it different, such as a new job or a second child.")
			.addText((text) => {
				this.nameInput = text.inputEl;
				text.setValue(this.name).onChange((value) => {
					this.name = cleanCell(value);
					this.autoName = false;
				});
				onEnter(text.inputEl, () => void this.submit());
				window.setTimeout(() => text.inputEl.select(), 0);
			});
		new Setting(contentEl)
			.setName("Status")
			.setDesc(budget ? "The forecast counts in the month. A scenario is a what-if next to it: it never counts until you make it the forecast. A confirmed one has certain amounts and goes before another forecast for the same month. What really happened comes from your bank months." : "A projection is what you expect; it counts until an actual snapshot takes its place. A scenario is a what-if: it never counts.")
			.addDropdown((dropdown) =>
				dropdown
					.addOption("projection", budget ? "Forecast" : "Projection")
					.addOption("scenario", "Scenario")
					.addOption("actual", budget ? "Forecast, confirmed" : "Actual")
					.setValue(this.status)
					.onChange((value) => {
						this.status = parseStatus(value);
						this.rename();
					}),
			);
		new Setting(contentEl)
			.setName("Incomplete")
			.setDesc(budget ? "It misses part of the month, such as the income. It then stays out of the chart per month." : "It misses positions, such as the home or a debt. It then feeds the trend per position, not your net worth over time.")
			.addToggle((toggle) => toggle.setValue(this.partial).onChange((value) => (this.partial = value)));
		if (!this.edit && this.from) {
			this.copySetting = new Setting(contentEl).addToggle((toggle) => toggle.setValue(this.copy).onChange((value) => (this.copy = value)));
			this.describeCopy();
		}
		new Setting(contentEl).setClass("fm-save").addButton((button) =>
			button
				.setButtonText(this.edit ? "Save" : "Create")
				.setCta()
				.onClick(() => void this.submit()),
		);
	}

	/** How many lines the copy gets in the chosen month, and how many stay behind. */
	private describeCopy(): void {
		if (!this.from || !this.copySetting) return;
		const lines = linesFor(this.from, this.at).length;
		const left = this.from.lines.length - lines;
		// The month on screen does not say which snapshot it carries on from, so the name alone means little.
		const counts = this.kind === "budget" && isMonth(this.at) && budgetFor(this.plugin.snapshots("budget"), this.at)?.path === this.from.path;
		this.copySetting.setName(counts ? `Start with the forecast of ${atLabel(this.at, this.plugin.locale)}` : `Start with the lines of ${this.from.name}`);
		const carried = counts && this.from.at !== this.at ? `${this.from.name}, from ${atLabel(this.from.at, this.plugin.locale)}. ` : "";
		this.copySetting.setDesc(`${carried}${lines} ${lines === 1 ? "line" : "lines"}. You then change only what differs.${left ? ` ${left} one-off or stopped ${left === 1 ? "line stays" : "lines stay"} behind.` : ""}`);
	}

	private async submit(): Promise<void> {
		const budget = this.kind === "budget";
		if (!(budget ? isMonth(this.at) : isDate(this.at))) {
			new Notice(budget ? "Choose the month." : "Choose the date.");
			return;
		}
		const name = this.name || atLabel(this.at, this.plugin.locale);
		if (this.edit && this.from) {
			if (await this.plugin.editMeta(this.from, { name, at: this.at, status: this.status, partial: this.partial })) this.close();
			return;
		}
		const path = await this.plugin.createSnapshot({ kind: this.kind, name, at: this.at, status: this.status, partial: this.partial, from: this.copy ? this.from : null });
		if (path === null) return;
		this.close();
		this.onCreated?.(path);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** Types to pick from, next to the ones in use. */
const TYPES = ["Salary", "Internet", "Energy", "Health insurance", "Allowance", "Tax refund", "Bonus", "Sale", "Mortgage", "Loan", "Upkeep", "Depreciation"];

/** Add a line to a snapshot, or change one. */
export class LineModal extends Modal {
	private label: string;
	private category: string;
	private type: PositionType;
	private owner: string;
	private amount: string;
	private note: string;
	private sort: string;
	private leeway: Leeway | null;
	private origin: string;
	private checked: string;
	private unit: string;
	private provider: string;
	private account: string;
	private every: Every | null;
	private due: string;
	private covers: string;
	private stopped: string;
	private once: boolean;
	private paid: boolean;
	private interest: string;
	private repayment: string;
	/** Whether a change holds from a month on, or only changes the note itself. */
	private readonly byMonth: boolean;
	private from: string;
	/** The month the dialog opened with. */
	private readonly shown: string;

	constructor(
		app: App,
		private readonly plugin: MoneySnapshots,
		private readonly snapshot: Snapshot,
		private readonly line: Line | null,
		preset: { category?: string; type?: PositionType; once?: boolean } = {},
		/** The month on screen. */
		month = "",
	) {
		super(app);
		this.byMonth = line !== null && changesByMonth(snapshot, plugin.snapshots("budget"));
		this.from = this.shown = month || snapshot.at;
		this.label = line?.label ?? "";
		this.category = line?.category ?? preset.category ?? "";
		this.type = line?.type ?? preset.type ?? "asset";
		this.owner = line?.owner ?? "";
		this.amount = line ? storeAmount(line.cents) : "";
		this.note = line?.note ?? "";
		this.sort = line?.sort ?? "";
		this.leeway = line?.leeway ?? null;
		this.origin = line?.origin ?? "";
		this.checked = line?.checked ?? "";
		this.unit = line?.unit ?? "";
		this.provider = line?.provider ?? "";
		this.account = line?.account ?? "";
		this.every = line?.every ?? null;
		this.due = line?.due ?? "";
		this.covers = line?.covers ?? "";
		this.stopped = line?.stopped ?? "";
		this.once = line?.once ?? preset.once ?? false;
		this.paid = line?.paid ?? false;
		const part = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : storeAmount(cents));
		this.interest = part(line?.interest);
		this.repayment = part(line?.repayment);
	}

	onOpen(): void {
		this.modalEl.addClass("fm-modal");
		const kind = this.snapshot.kind;
		const word = KIND_INFO[kind].line.toLowerCase();
		this.setTitle(this.line ? `Edit ${word}` : `Add ${word}`);
		const { contentEl } = this;
		const submit = () => void this.submit();
		// Mostly it is the amount that changes, and from when.
		if (this.line) this.amountField(contentEl, submit);
		if (this.byMonth)
			new Setting(contentEl)
				.setName("From")
				.setDesc("Earlier months keep what they had.")
				.addText((text) => {
					text.inputEl.type = "month";
					text.setValue(this.from).onChange((value) => (this.from = value.trim()));
					onEnter(text.inputEl, submit);
				});
		new Setting(contentEl).setName("Name").addText((text) => {
			text
				.setPlaceholder(kind === "budget" ? "Electricity" : "Savings account")
				.setValue(this.label)
				.onChange((value) => (this.label = cleanCell(value)));
			onEnter(text.inputEl, submit);
			if (!this.line) window.setTimeout(() => text.inputEl.focus(), 0);
		});
		if (kind === "balance")
			new Setting(contentEl).setName("Type").addDropdown((dropdown) =>
				dropdown
					.addOption("asset", "Asset")
					.addOption("debt", "Debt")
					.setValue(this.type)
					.onChange((value) => (this.type = value === "debt" ? "debt" : "asset")),
			);
		const known = kind === "budget" ? this.plugin.settings.categories.map((c) => c.name) : [];
		const used = this.plugin.snapshots(kind).flatMap((s) => s.lines.map((l) => l.category));
		const options = [...new Set([...known, ...used].filter(Boolean))];
		new Setting(contentEl)
			.setName(kind === "budget" ? "Category" : "Group")
			.setDesc(kind === "budget" ? "Pick one or type a new one; a new one counts as an expense until you give it a role in the settings." : "Such as savings, investments, pension, home or mortgage.")
			.addText((text) => {
				const list = contentEl.createEl("datalist", { attr: { id: "fm-category-options" } });
				for (const option of options) list.createEl("option", { attr: { value: option } });
				text.inputEl.setAttribute("list", "fm-category-options");
				text.setValue(this.category).onChange((value) => (this.category = cleanCell(value)));
				onEnter(text.inputEl, submit);
			});
		if (kind === "budget") {
			new Setting(contentEl).setName("Paid").addDropdown((dropdown) => {
				dropdown.addOption("", "Every month");
				for (const every of EVERIES) dropdown.addOption(every, EVERY_LABEL[every]);
				dropdown.setValue(this.every ?? "").onChange((value) => {
					this.every = parseEvery(value);
					months.settingEl.toggle(this.every !== null);
				});
			});
			const months = new Setting(contentEl)
				.setName("In month")
				.setDesc("The first one is enough, such as 3 for March. Empty spreads it over the year.")
				.addText((text) => {
					text.setPlaceholder("3").setValue(this.due).onChange((value) => (this.due = value));
					onEnter(text.inputEl, submit);
				});
			months.settingEl.toggle(this.every !== null);
			this.coversField(contentEl, submit);
			this.choice(contentEl, "Provider", "provider", "Who you pay, or who pays you.", submit);
			this.choice(contentEl, "Type", "sort", "What it is, such as Internet or Salary. Lines of one type share their history.", submit);
			this.choice(contentEl, "Person", "owner", "", submit);
			this.choice(contentEl, "Account", "account", "", submit);
		}
		if (kind === "balance")
			new Setting(contentEl)
				.setName("Owner")
				.setDesc("Optional: whose it is.")
				.addText((text) => {
					text.setValue(this.owner).onChange((value) => (this.owner = cleanCell(value)));
					onEnter(text.inputEl, submit);
				});
		if (!this.line) this.amountField(contentEl, submit);
		new Setting(contentEl).setName("Note").addText((text) => {
			text.setValue(this.note).onChange((value) => (this.note = cleanCell(value)));
			onEnter(text.inputEl, submit);
		});
		this.labels(contentEl, kind, submit);
		new Setting(contentEl).setClass("fm-save").addButton((button) =>
			button
				.setButtonText(this.line ? "Save" : "Add")
				.setCta()
				.onClick(submit),
		);
	}

	private amountField(el: HTMLElement, submit: () => void): void {
		const budget = this.snapshot.kind === "budget";
		new Setting(el)
			.setName(budget ? "Amount" : "Balance")
			.setDesc(budget ? "Of one payment." : "A debt as a positive amount.")
			.addText((text) => {
				text.inputEl.inputMode = "decimal";
				text
					.setPlaceholder("0.00")
					.setValue(this.amount)
					.onChange((value) => (this.amount = value));
				onEnter(text.inputEl, submit);
				if (this.line) window.setTimeout(() => text.inputEl.select(), 0);
			});
	}

	/** Which months a payment is for: a few usual ones to pick, or months of your own. */
	private coversField(el: HTMLElement, submit: () => void): void {
		const usual: Record<string, string> = { "": "The month it is paid in", "previous month": "The month before", "next month": "The month after", "previous quarter": "The quarter before", year: "The whole calendar year" };
		const own = "own";
		let isOwn = !(this.covers in usual);
		new Setting(el)
			.setName("Is for")
			.setDesc("Under costs the amount counts there.")
			.addDropdown((dropdown) => {
				for (const [value, label] of Object.entries(usual)) dropdown.addOption(value, label);
				dropdown
					.addOption(own, "Other months")
					.setValue(isOwn ? own : this.covers)
					.onChange((value) => {
						isOwn = value === own;
						this.covers = isOwn ? "" : value;
						months.settingEl.toggle(isOwn);
					});
			});
		const months = new Setting(el)
			.setName("Which months")
			.setDesc("Such as 2027-01, or 2027-01 to 2027-06. With days a part of a month counts for its part.")
			.addText((text) => {
				text.setPlaceholder("2027-01 to 2027-06").setValue(isOwn ? this.covers : "").onChange((value) => (this.covers = value.trim()));
				onEnter(text.inputEl, submit);
			});
		months.settingEl.toggle(isOwn);
	}

	/** A text field that offers what other lines have there. */
	private choice(el: HTMLElement, name: string, field: "provider" | "sort" | "owner" | "account", desc: string, submit: () => void): void {
		new Setting(el).setName(name).setDesc(desc).addText((text) => {
			const id = `fm-${field}-options`;
			const list = el.createEl("datalist", { attr: { id } });
			const used = this.plugin.snapshots("budget").flatMap((s) => s.lines.map((l) => l[field] ?? ""));
			for (const option of new Set([...used, ...(field === "sort" ? TYPES : [])].filter(Boolean))) list.createEl("option", { attr: { value: option } });
			text.inputEl.setAttribute("list", id);
			text.setValue(this[field]).onChange((value) => (this[field] = cleanCell(value)));
			onEnter(text.inputEl, submit);
		});
	}

	/** Everything that says what kind of amount it is and whether it is still right; all of it may stay empty. */
	private labels(el: HTMLElement, kind: Kind, submit: () => void): void {
		new Setting(el).setName("Labels").setDesc("All optional.").setHeading().setClass("fm-labels");
		new Setting(el)
			.setName("Source")
			.setDesc("Where the amount comes from: a letter, a contract, a [[note]] or a web address.")
			.addText((text) => {
				text.setValue(this.origin).onChange((value) => (this.origin = cleanCell(value)));
				onEnter(text.inputEl, submit);
			});
		new Setting(el)
			.setName("Last checked")
			.setDesc("The day you last saw that the amount is right.")
			.addText((text) => {
				text.inputEl.type = "date";
				text.setValue(this.checked).onChange((value) => (this.checked = isDate(value) ? value : ""));
				onEnter(text.inputEl, submit);
			});
		if (kind !== "budget") return;
		new Setting(el)
			.setName("Belongs to")
			.setDesc("A home or a car. The lines of a category are then summed per one.")
			.addText((text) => {
				const list = el.createEl("datalist", { attr: { id: "fm-unit-options" } });
				const used = this.plugin.snapshots("budget").flatMap((s) => s.lines.map((l) => l.unit ?? ""));
				for (const option of new Set(used.filter(Boolean))) list.createEl("option", { attr: { value: option } });
				text.inputEl.setAttribute("list", "fm-unit-options");
				text.setValue(this.unit).onChange((value) => (this.unit = cleanCell(value)));
				onEnter(text.inputEl, submit);
			});
		new Setting(el)
			.setName("Stopped from")
			.setDesc("The first month it no longer counts. Empty when it goes on.")
			.addText((text) => {
				text.inputEl.type = "month";
				text.setValue(this.stopped).onChange((value) => (this.stopped = parseMonth(value)));
				onEnter(text.inputEl, submit);
			});
		new Setting(el)
			.setName("Leeway")
			.setDesc("What you can do about it.")
			.addDropdown((dropdown) => {
				dropdown.addOption("", "No label");
				for (const leeway of LEEWAYS) dropdown.addOption(leeway, LEEWAY_LABEL[leeway]);
				dropdown.setValue(this.leeway ?? "").onChange((value) => (this.leeway = parseLeeway(value)));
			});
		new Setting(el)
			.setName("One-off")
			.setDesc("Counts only in the first month of this snapshot, such as a bonus or a sale.")
			.addToggle((toggle) => toggle.setValue(this.once).onChange((value) => (this.once = value)));
		new Setting(el)
			.setName("Paid")
			.setDesc("Only for upkeep and depreciation: the money really leaves the bank.")
			.addToggle((toggle) => toggle.setValue(this.paid).onChange((value) => (this.paid = value)));
		for (const [name, field, desc] of [
			["Interest", "interest", "For a mortgage or loan: the part that is a cost. One of the two is enough."],
			["Repayment", "repayment", "The part that lowers the debt."],
		] as const)
			new Setting(el)
				.setName(name)
				.setDesc(desc)
				.addText((text) => {
					text.inputEl.inputMode = "decimal";
					text.setValue(this[field]).onChange((value) => (this[field] = value));
					onEnter(text.inputEl, submit);
				});
	}

	private saving = false;

	private async submit(): Promise<void> {
		if (this.saving) return;
		if (!this.label) {
			new Notice("Give it a name.");
			return;
		}
		const cents = parseAmount(this.amount || "0");
		if (cents === null) {
			new Notice("That amount is not a number.");
			return;
		}
		const interest = parseAmount(this.interest);
		const repayment = parseAmount(this.repayment);
		if ((this.interest.trim() && interest === null) || (this.repayment.trim() && repayment === null)) {
			new Notice("The interest or repayment is not a number.");
			return;
		}
		// Without a rhythm the cell may hold something of the user's own, such as an end date; that stays.
		const due = this.every ? parseDue(this.due) : this.line?.every ? "" : (this.line?.due ?? "");
		if (this.every && this.due.trim() && !due) {
			new Notice("The month is a number from 1 to 12.");
			return;
		}
		const covers = parseCovers(this.covers);
		if (this.covers && !covers) {
			new Notice("Write the months it is for as 2027-01, or 2027-01 to 2027-06.");
			return;
		}
		const key = this.line?.key ?? null;
		const values = { provider: this.provider, account: this.account, every: this.every, due, covers, label: this.label, category: this.category, type: this.type, owner: this.owner, cents, note: this.note, sort: this.sort, leeway: this.leeway, origin: this.origin, checked: this.checked, unit: this.unit, stopped: this.stopped, once: this.once, paid: this.paid, interest, repayment };
		// Only what was changed in this dialog, so an amount saved in the meantime stays.
		const opened = this.line;
		const changed = opened ? (Object.fromEntries(Object.entries(values).filter(([field, value]) => (value ?? "") !== (opened[field as keyof Line] ?? ""))) as Partial<Line>) : {};
		// Another month may have had another amount, so there everything that says what is paid counts.
		if (this.byMonth && this.from !== this.shown) Object.assign(changed, { cents, every: this.every, due, interest, repayment });
		if (opened && !Object.keys(changed).length) {
			this.close();
			return;
		}
		if (this.byMonth && !isMonth(this.from)) {
			new Notice("Choose the month from which it changes.");
			return;
		}
		this.saving = true;
		const saved =
			opened && this.byMonth
				? await this.plugin.changeFrom(opened, changed, this.from)
				: await this.plugin.editLines(this.snapshot.path, (lines) => {
						if (key === null) return [...lines, { ...values, key: newKey(this.label, lines), cells: [] }];
						if (!lines.some((l) => l.key === key)) throw new Error(`"${this.label}" is no longer in the note.`);
						return lines.map((l) => (l.key === key ? { ...l, ...changed } : l));
					});
		this.saving = false;
		if (saved) this.close();
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
