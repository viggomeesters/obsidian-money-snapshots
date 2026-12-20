import { PluginSettingTab, Setting, type App, type SettingDefinitionItem } from "obsidian";
import { categoriesText, cleanCurrency, DEFAULT_SETTINGS, parseCategories, type Layout } from "./config.ts";
import { cleanFolder } from "./events.ts";
import { KIND_INFO, type Kind } from "./model.ts";
import type MoneySnapshots from "./main.ts";

const FOLDER_DESC = "New snapshots go here. Every note with a finance property is shown, wherever it is.";
const BANK_DESC =
	"Where your bank months are written: notes with finance: bank, one per month. Empty: the monthly budget folder. Bank months are read wherever they are; this folder is shown when there are none yet.";
const LAYOUT_DESC =
	"Plain: one note per snapshot. Event packages: a dated folder per snapshot, in the Bubble Vault format. Automatic: event packages when the vault has a Bubble Vault profile.";
const PREFIX_DESC = "Event packages only: the word after the date in the name, as in 20261214-budget-december-2026.";
const CURRENCY_DESC = "Three letters, such as EUR, USD or GBP. Amounts in notes are plain numbers; this only sets how they are shown.";
const CATEGORY_DESC =
	"One per line as Name = role. Roles: income, expense, savings (set aside before living) and living (your budget for daily spending). The order here is the order and colour on the dashboard. A category in a note that is not listed counts as an expense.";

const KINDS: Kind[] = ["budget", "balance"];

/**
 * Obsidian 1.13 and later render the tab from getSettingDefinitions(), which
 * also puts every setting in the settings search; older versions call display().
 */
export class FinanceSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: MoneySnapshots,
	) {
		super(app, plugin);
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: "group",
				heading: "New snapshots",
				items: [
					...KINDS.map((k) => ({ name: `${KIND_INFO[k].label}: folder`, desc: FOLDER_DESC, render: (s: Setting) => this.folderRow(s, k) })),
					{ name: "Bank months: folder", desc: BANK_DESC, render: (s: Setting) => this.bankRow(s) },
					{ name: "Note layout", desc: LAYOUT_DESC, render: (s: Setting) => this.layoutRow(s) },
					...KINDS.map((k) => ({ name: `${KIND_INFO[k].label}: event name`, desc: PREFIX_DESC, render: (s: Setting) => this.prefixRow(s, k) })),
				],
			},
			{
				type: "group",
				heading: "Amounts",
				items: [
					{ name: "Currency", desc: CURRENCY_DESC, render: (s: Setting) => this.currencyRow(s) },
					{ name: "Budget categories", desc: CATEGORY_DESC, render: (s: Setting) => this.categoryRow(s) },
				],
			},
		];
	}

	display(): void {
		const el = this.containerEl;
		el.empty();
		new Setting(el).setName("New snapshots").setHeading();
		for (const k of KINDS) this.folderRow(new Setting(el).setName(`${KIND_INFO[k].label}: folder`).setDesc(FOLDER_DESC), k);
		this.bankRow(new Setting(el).setName("Bank months: folder").setDesc(BANK_DESC));
		this.layoutRow(new Setting(el).setName("Note layout").setDesc(LAYOUT_DESC));
		for (const k of KINDS) this.prefixRow(new Setting(el).setName(`${KIND_INFO[k].label}: event name`).setDesc(PREFIX_DESC), k);
		new Setting(el).setName("Amounts").setHeading();
		this.currencyRow(new Setting(el).setName("Currency").setDesc(CURRENCY_DESC));
		this.categoryRow(new Setting(el).setName("Budget categories").setDesc(CATEGORY_DESC));
	}

	private folderRow(s: Setting, kind: Kind): void {
		s.addText((text) =>
			text
				.setPlaceholder(DEFAULT_SETTINGS.folders[kind])
				.setValue(this.plugin.settings.folders[kind])
				.onChange(async (value) => {
					this.plugin.settings.folders[kind] = cleanFolder(value);
					await this.plugin.saveSettings();
				}),
		);
	}

	private bankRow(s: Setting): void {
		s.addText((text) =>
			text
				.setPlaceholder(this.plugin.settings.folders.budget)
				.setValue(this.plugin.settings.folders.bank)
				.onChange(async (value) => {
					this.plugin.settings.folders.bank = cleanFolder(value);
					await this.plugin.saveSettings();
				}),
		);
	}

	private prefixRow(s: Setting, kind: Kind): void {
		s.addText((text) =>
			text
				.setPlaceholder(DEFAULT_SETTINGS.prefixes[kind])
				.setValue(this.plugin.settings.prefixes[kind])
				.onChange(async (value) => {
					this.plugin.settings.prefixes[kind] = value.trim();
					await this.plugin.saveSettings();
				}),
		);
	}

	private layoutRow(s: Setting): void {
		s.addDropdown((dropdown) =>
			dropdown
				.addOption("auto", "Automatic")
				.addOption("plain", "Plain notes")
				.addOption("events", "Event packages")
				.setValue(this.plugin.settings.layout)
				.onChange(async (value) => {
					this.plugin.settings.layout = (["auto", "plain", "events"] as Layout[]).find((l) => l === value) ?? "auto";
					await this.plugin.saveSettings();
				}),
		);
	}

	private currencyRow(s: Setting): void {
		s.addText((text) =>
			text
				.setPlaceholder(DEFAULT_SETTINGS.currency)
				.setValue(this.plugin.settings.currency)
				.onChange(async (value) => {
					const code = cleanCurrency(value);
					if (!code) return;
					this.plugin.settings.currency = code;
					await this.plugin.saveSettings();
				}),
		);
	}

	private categoryRow(s: Setting): void {
		s.addTextArea((area) => {
			area.inputEl.rows = 12;
			area.inputEl.addClass("fm-setting-area");
			area.setValue(categoriesText(this.plugin.settings.categories)).onChange(async (value) => {
				const rules = parseCategories(value);
				if (!rules.length) return;
				this.plugin.settings.categories = rules;
				await this.plugin.saveSettings();
			});
		});
	}
}
