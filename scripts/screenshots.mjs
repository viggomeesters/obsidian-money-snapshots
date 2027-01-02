// Regenerates the README screenshots from an invented household.
//
//   node scripts/screenshots.mjs --vault <name of the test vault> [--port 9333] [--out docs/images]
//
// Needs an Obsidian that was started with --remote-debugging-port and has
// Money Snapshots enabled in an empty test vault: see docs/screenshots.md.
// It talks to Obsidian over the debugging port and needs no packages (Node
// 22.18 or later). It only works in the vault you name, and only when that
// vault holds no notes other than its own demo household.
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const arg = (name, fallback) => {
	const at = process.argv.indexOf(`--${name}`);
	return at === -1 ? fallback : process.argv[at + 1];
};
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const port = arg("port", "9333");
const out = resolve(root, arg("out", "docs/images"));
const vault = arg("vault", "");
if (!vault || !/^\d+$/.test(port ?? "")) throw new Error("Usage: node scripts/screenshots.mjs --vault <name of the test vault> [--port 9333] [--out docs/images]");
const FOLDER = "Demo household";

const targets = await (await fetch(`http://localhost:${port}/json`)).json();
const windows = targets.filter((t) => t.type === "page" && t.url.startsWith("app://"));
if (windows.length !== 1) throw new Error(`Expected one Obsidian window on port ${port}, found ${windows.length}. Open only the test vault.`);
const target = windows[0];
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
	socket.addEventListener("open", resolve);
	socket.addEventListener("error", reject);
});
let nextId = 0;
const waiting = new Map();
socket.addEventListener("close", () => {
	for (const done of waiting.values()) done.reject(new Error("Obsidian closed the connection."));
	waiting.clear();
});
socket.addEventListener("message", (event) => {
	const message = JSON.parse(event.data);
	const done = waiting.get(message.id);
	if (!done) return;
	waiting.delete(message.id);
	if (message.error) done.reject(new Error(message.error.message));
	else done.resolve(message.result);
});
const send = (method, params = {}) =>
	new Promise((resolve, reject) => {
		const id = ++nextId;
		const timer = setTimeout(() => reject(new Error(`Obsidian did not answer ${method} in time.`)), 60000);
		waiting.set(id, { resolve: (value) => (clearTimeout(timer), resolve(value)), reject: (error) => (clearTimeout(timer), reject(error)) });
		socket.send(JSON.stringify({ id, method, params }));
	});
/** Runs `fn` inside Obsidian with `args` and returns what it returns. */
async function run(fn, ...args) {
	const result = await send("Runtime.evaluate", { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
	if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
	return result.result.value;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// --- The invented household ---

const TOTAL = 14;
const made = await run(async (folder, vault, total) => {
	const app = window.app;
	if (app.vault.getName() !== vault) return { error: `The open vault is "${app.vault.getName()}", not "${vault}".` };
	const plugin = app.plugins.plugins["money-snapshots"];
	if (!plugin) return { error: "Money Snapshots is not enabled in this vault." };
	if (!plugin.ready) return { error: "Money Snapshots is still reading the vault; try again in a moment." };
	const other = app.vault.getMarkdownFiles().filter((f) => !f.path.startsWith(`${folder}/`));
	if (other.length) return { error: `This vault has ${other.length} notes of its own; use an empty test vault.` };
	const all = [...plugin.snapshots("budget"), ...plugin.snapshots("balance")];
	if (all.length && all.length !== total) return { error: `"${folder}" holds ${all.length} of ${total} snapshots; delete the folder and run again.` };
	plugin.settings.folders = { budget: folder, balance: folder, bank: "" };
	plugin.settings.currency = "EUR";
	await plugin.saveSettings();
	if (all.length) return { made: 0 };
	const L = (label, category, amount, extra = {}) => ({ key: label.toLowerCase().replace(/[^a-z0-9]+/g, "-"), label, category, type: "asset", owner: "", cents: Math.round(amount * 100), note: "", cells: [], ...extra });
	// What each line is, what can be done about it, where it comes from and when it was checked. The gym has no labels yet.
	const labels = {
		"Salary Robin": ["Salary", null, "Payslip", "2026-11-25", { label: "Full time", provider: "Northwind", owner: "Robin" }],
		"Salary Sam": ["Salary", null, "Payslip", "2026-11-25", { label: "Four days", provider: "Bright Labs", owner: "Sam" }],
		"Child benefit": ["Allowance", null, "Decision letter", "2026-10-02", { every: "quarter", due: "1, 4, 7, 10", covers: "previous quarter" }],
		Mortgage: ["Mortgage", "fixed", "Yearly statement of the bank", "2026-12-01", { provider: "Harbour Bank", covers: "previous month", account: "Joint account", unit: "Lake street", interest: 72000, repayment: 52000 }],
		"Home insurance": ["Insurance", "cancellable", "Policy", "2026-09-14", { provider: "Umbra", unit: "Lake street", every: "year", due: "3" }],
		"Municipal taxes": ["Tax", "fixed", "Assessment 2026", "2026-03-02", { unit: "Lake street" }],
		"Electricity and gas": ["Energy", "fixed", "Contract until June 2027", "2026-12-01", { provider: "Greenwatt" }],
		Water: ["Water", "fixed", "Yearly bill", "2026-08-20"],
		Internet: ["Internet", "cancellable", "Contract", "2026-12-01", { label: "Fiber 1000", provider: "Fastline", account: "Joint account", note: "€ 45 until April 2028, then € 60." }],
		"Car insurance and tax": ["Insurance", "fixed", "Policy", "2026-09-14"],
		"Train pass": ["Travel", "cancellable", "Bank", "2026-12-01"],
		"Health insurance": ["Health insurance", "fixed", "Policy 2026", "2026-02-11", { provider: "Caretta" }],
		Daycare: ["Daycare", "fixed", "Contract, two days", "2026-11-30"],
		Streaming: ["Subscription", "cancellable", "Bank", "2026-12-01"],
		Phones: ["Subscription", "cancellable", "", ""],
		"Student loan": ["Loan", "fixed", "Loan statement", "2026-07-15", { interest: 4820 }],
		"Groceries and fun": ["Groceries", "target", "Our own target", "2026-12-01"],
	};
	const label = (lines) =>
		lines.map((l) => {
			const [sort, leeway, origin, checked, more = {}] = labels[l.label] ?? [];
			return sort ? { ...l, sort, leeway, origin, checked, ...more } : l;
		});
	const base = [
		L("Salary Robin", "Income", 3350),
		L("Salary Sam", "Income", 2480, { note: "four days a week" }),
		L("Child benefit", "Benefits", 285),
		L("Mortgage", "Housing", 1240),
		L("Home insurance", "Housing", 462),
		L("Municipal taxes", "Housing", 86),
		L("Electricity and gas", "Utilities", 145),
		L("Water", "Utilities", 24.75),
		L("Internet", "Utilities", 45),
		L("Car insurance and tax", "Transport", 112),
		L("Train pass", "Transport", 64),
		L("Health insurance", "Health", 318.4),
		L("Daycare", "Children", 620, { note: "two days, after allowance" }),
		L("Streaming", "Subscriptions", 21.98),
		L("Phones", "Subscriptions", 32),
		L("Gym", "Subscriptions", 29.9),
		L("Student loan", "Debts", 138.2),
		L("Index fund", "Savings", 400),
		L("Buffer", "Savings", 250),
		L("Clothes and furniture", "Living", 120, { leeway: "deferrable", sort: "Things", origin: "Average of 2026", checked: "2026-12-01" }),
		L("Upkeep of the home", "Housing", 175, { unit: "Lake street", leeway: "deferrable", sort: "Upkeep", origin: "One percent of the value a year", checked: "2026-12-01" }),
		L("Wear of the car", "Transport", 140, { sort: "Depreciation", leeway: "fixed", origin: "Price over ten years", checked: "2026-12-01" }),
		L("Groceries and fun", "Living", 1350),
	];
	const change = (lines, edits, add = [], remove = []) => [...lines.filter((l) => !remove.includes(l.label)).map((l) => (l.label in edits ? { ...l, cents: Math.round(edits[l.label] * 100) } : l)), ...add];
	const summer = change(base, { "Salary Robin": 3200, "Electricity and gas": 128, Daycare: 590, "Index fund": 300 }, [L("Car loan", "Debts", 189)]);
	const second = change(base, { "Salary Sam": 1890, "Child benefit": 570, Daycare: 310, "Groceries and fun": 1500, "Index fund": 250 }, [L("Parental leave pay", "Income", 410), L("Rent of the old flat", "Housing", 640, { unit: "Old flat", sort: "Rent", leeway: "cancellable", origin: "Lease, ends in April", checked: "2026-12-10" })], ["Gym"]);
	const daycare = change(second, { "Salary Sam": 2230, Daycare: 1180, "Index fund": 300 }, [], ["Parental leave pay", "Rent of the old flat"]);
	let count = 0;
	// Two years earlier, with another employer and other providers, so a line has a history.
	const before = (lines, others) => label(lines).map((l) => (others[l.key] ? { ...l, ...others[l.key] } : l));
	const early = { "salary-robin": { label: "Full time", provider: "Old Mill" }, internet: { label: "Cable 300", provider: "Cablecom", note: "" }, "health-insurance": { provider: "Oakshield" } };
	const create = async (kind, name, at, status, lines, partial = false) => {
		const path = await plugin.createSnapshot({ kind, name, at, status, partial, from: null });
		if (!path) throw new Error(`Could not create ${name}.`);
		if (!(await plugin.editLines(path, () => (kind === "budget" && !lines[0].provider ? label(lines) : lines)))) throw new Error(`Could not fill ${name}.`);
		count++;
	};
	await create("budget", "Early 2025", "2025-02", "actual", before(change(base, { "Salary Robin": 2780, Internet: 52.5, "Health insurance": 286 }, [], ["Daycare"]), early));
	await create("budget", "New job", "2025-11", "actual", before(change(summer, { "Salary Robin": 3050, Internet: 39.95, "Health insurance": 302 }), { "health-insurance": early["health-insurance"] }));
	await create("budget", "After the summer", "2026-09", "actual", summer);
	await create("budget", "December 2026", "2026-12", "actual", base);
	const oneOff = [L("Bonus Robin", "Income", 1200, { sort: "Bonus", origin: "Letter from work", checked: "2026-12-10", once: true, covers: "year" }), L("Boiler", "Housing", 3200, { unit: "Lake street", sort: "Upkeep", leeway: "fixed", origin: "Quote", checked: "2026-12-10", once: true, paid: true })];
	await create("budget", "Second child", "2027-02", "projection", [...second, ...oneOff]);
	await create("budget", "Both at daycare", "2027-05", "projection", daycare);
	await create("budget", "Sam back to four days", "2027-02", "scenario", change(second, { "Salary Sam": 2480, Daycare: 620, "Index fund": 400 }));
	const B = (label, type, group, owner, amount, note = "") => L(label, group, amount, { type, owner, note, origin: note ? "" : "Bank statement", checked: note ? "" : "2026-12-01" });
	const balance = (savings, fund, pension, home, mortgage, loan, car) => [
		B("Savings account", "asset", "Savings", "Both", savings),
		B("Buffer account", "asset", "Savings", "Both", 4000),
		B("Index fund", "asset", "Investments", "Both", fund),
		B("Pension pot", "asset", "Pension", "Robin", pension),
		B("Home", "asset", "Home", "Both", home, "estimate"),
		B("Mortgage", "debt", "Home", "Both", mortgage),
		B("Student loan", "debt", "Loans", "Sam", loan),
		...(car ? [B("Car loan", "debt", "Loans", "Robin", car)] : []),
	];
	await create("balance", "Start of 2026", "2026-01-01", "actual", balance(9200, 11800, 14100, 395000, 301500, 23900, 5300));
	await create("balance", "Spring check-in", "2026-04-18", "actual", balance(11350, 13900, 15050, 395000, 299800, 23350, 4100));
	await create("balance", "After the summer", "2026-09-05", "actual", balance(10100, 16400, 16300, 410000, 297700, 22700, 2300));
	await create("balance", "December 2026", "2026-12-14", "actual", balance(13650, 18950, 17200, 410000, 296100, 22250, 0));
	await create("balance", "Savings check", "2026-06-20", "actual", [B("Savings account", "asset", "Savings", "Both", 12200), B("Buffer account", "asset", "Savings", "Both", 4000), B("Index fund", "asset", "Investments", "Both", 15100)], true);
	// A balance series: what the bank's yearly statements say about the mortgage.
	const rows = [];
	for (let i = 0; i < 30; i++) {
		const date = new Date(Date.UTC(2024, 5 + i, 1));
		rows.push(`| ${date.toISOString().slice(0, 7)} | ${(309200 - i * 437 - (i > 14 ? 2500 : 0)).toFixed(2)} | ${i === 15 ? "extra repayment" : ""} |`);
	}
	await app.vault.create(`${folder}/Mortgage balance.md`, `---\nfinance: series\nkey: mortgage\ntype: debt\ngroup: Home\nowner: Both\n---\n\n# Mortgage\n\n| Date | Amount | Note |\n| --- | ---: | --- |\n${rows.join("\n")}\n`);
	// And the value of the home per year, from the municipality's letter.
	await app.vault.create(`${folder}/Home value.md`, `---\nfinance: series\nkey: home\ntype: asset\ngroup: Home\nowner: Both\n---\n\n# Home\n\n| Date | Amount | Note |\n| --- | ---: | --- |\n| 2024-06-30 | 372000 | bought |\n| 2025-01-01 | 381000 | valuation |\n`);
	// Bank months, July to December 2026, as the export tool writes them; December is not closed yet.
	const months = [
		["2026-07", summer, 1.0, true],
		["2026-08", summer, 1.06, true],
		["2026-09", summer, 0.97, true],
		["2026-10", summer, 1.02, true],
		["2026-11", summer, 1.11, true],
		["2026-12", base, 0.62, false],
	];
	const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
	let saved = 0;
	for (const [index, [period, budget, living, complete]] of months.entries()) {
		const wobble = (n) => Math.round(n * (1 + (((index * 7 + n) % 9) - 4) / 100) * 100) / 100;
		const rows = [];
		for (const line of budget) {
			const due = labels[line.label]?.[4]?.due;
			if (due && !due.split(", ").includes(String(Number(period.slice(5))))) continue;
			if (line.category === "Living" || ["Upkeep", "Depreciation"].includes(line.sort)) continue;
			const amount = ["Utilities", "Transport"].includes(line.category) ? wobble(line.cents / 100) : line.cents / 100;
			rows.push([line.label, line.category, amount, "", line.key]);
		}
		const living1 = Math.round(820 * living * 100) / 100;
		const living2 = Math.round(410 * living * 100) / 100;
		rows.push(["Supermarkets", "Living", living1, "", ""], ["Eating out and fun", "Living", living2, "", ""]);
		if (index === 4) rows.push(["Washing machine", "Living", 549, "replaced the old one", ""]);
		if (index === 2) rows.push(["Tax refund", "Income", 312, "", ""]);
		const sum = (role) => rows.filter((r) => (role === "in" ? ["Income", "Benefits"].includes(r[1]) : !["Income", "Benefits"].includes(r[1]))).reduce((t, r) => t + r[2], 0);
		const inflow = Math.round(sum("in") * 100) / 100;
		const spent = Math.round(sum("out") * 100) / 100;
		const paid = Math.round(rows.filter((r) => ["Savings", "Debts"].includes(r[1])).reduce((t, r) => t + r[2], 0) * 100) / 100;
		const net = Math.round((inflow - spent) * 100) / 100;
		const [year, m] = period.split("-");
		const title = `Bank ${MONTH_NAMES[Number(m) - 1]} ${year}`;
		const table = rows.map((r) => `| ${r[0]} | ${r[1]} | ${r[2].toFixed(2)} | ${r[3]} | ${r[4]} |`).join("\n");
		const failed = index === 4;
		const kept = Math.round((net - Math.round(net * 0.7 * 100) / 100) * 100) / 100;
		if (index === 4) saved = kept;
		await app.vault.create(
			`${folder}/${title}.md`,
			`---\nfinance: bank\nperiod: ${period}\ncomplete: ${complete}\ninflow: ${inflow}\nspent: ${spent}\nnet_change: ${net}\nnet_worth_change: ${Math.round((net + 437 + 300) * 100) / 100}\npaid_into_positions: ${paid}\ninterest: ${(3.1 + index * 0.4).toFixed(2)}\ncheck_classified: ${failed ? "nee" : "ja"}\ncheck_balanced: ja\ncheck_net_worth: ja\naccounts:\n  - account: "…4821"\n    net: ${Math.round(net * 0.7 * 100) / 100}\n  - account: "…0917"\n    net: ${kept}\n    key: savings-account\npositions:\n  - {key: mortgage, change: -437, exact: true}\n  - {key: index-fund, change: 300, exact: false}\n---\n\n# ${title}\n\n## Checks\n\n| Check | Result |\n| --- | --- |\n| Classified | ${failed ? "nee" : "ja"} |\n\n## Lines\n\n| Line | Category | Amount | Note | Key |\n| --- | --- | ---: | --- | --- |\n${table}\n`,
		);
	}
	// The balances around November, so that month can be checked against the bank.
	const seen = (day, savings, fund) => [B("Savings account", "asset", "Savings", "Both", savings), B("Index fund", "asset", "Investments", "Both", fund)].map((l) => ({ ...l, checked: day }));
	await create("balance", "Balances of 1 November", "2026-11-01", "actual", seen("2026-11-01", 12400, 17850), true);
	await create("balance", "Balances of 1 December", "2026-12-01", "actual", seen("2026-12-01", Math.round((12400 + saved) * 100) / 100, 18236.4), true);
	return { made: count };
}, FOLDER, vault, TOTAL);
if (made.error) {
	socket.close();
	throw new Error(made.error);
}
console.log(made.made ? `Made ${made.made} snapshots in "${FOLDER}".` : `Using the snapshots in "${FOLDER}".`);
await sleep(3000);

// --- The pictures ---

try {
	await send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 860, deviceScaleFactor: 2, mobile: false });
	await run(async () => {
		window.app.workspace.leftSplit.collapse();
		window.app.workspace.rightSplit.collapse();
		// Obsidian's own status bar would sit over the corner of the pictures.
		document.body.classList.add("is-taking-shots");
		if (!document.getElementById("money-snapshots-shots")) document.head.createEl("style", { text: ".is-taking-shots .status-bar { display: none; }", attr: { id: "money-snapshots-shots" } });
		await window.app.plugins.plugins["money-snapshots"].openCockpit("budget");
	});
	await sleep(1000);
	await pictures();
} finally {
	await run(() => {
		document.body.classList.remove("is-taking-shots");
		document.getElementById("money-snapshots-shots")?.remove();
	}).catch(() => undefined);
	await send("Emulation.clearDeviceMetricsOverride").catch(() => undefined);
	socket.close();
}

async function show(kind, screen, selected = {}, more = {}) {
	await run(
		async (kind, screen, selected, more) => {
			const leaf = window.app.workspace.getLeavesOfType("money-snapshots-cockpit")[0];
			await leaf.setViewState({ type: "money-snapshots-cockpit", active: true, state: { kind, screen, selected, extra: {}, overview: false, bank: false, ...more } });
		},
		kind,
		screen,
		selected,
		more,
	);
	await sleep(800);
	await run(() => void (document.querySelector(".fm-cockpit").scrollTop = 0));
}

async function shoot(name) {
	// The pointer rests in a corner, so no row or bar is drawn as hovered.
	await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 });
	await sleep(300);
	const clip = await run(() => {
		const box = document.querySelector(".fm-cockpit").getBoundingClientRect();
		return { x: box.x, y: box.y, width: box.width, height: box.height, scale: 1 };
	});
	const { data } = await send("Page.captureScreenshot", { format: "png", clip });
	writeFileSync(resolve(out, `${name}.png`), Buffer.from(data, "base64"));
	console.log(`${name}.png`);
}

/** A place in the overview, from its top. */
async function overview(name, nav) {
	await show("budget", "dashboard", {}, { overview: true, nav });
	await shoot(name);
}

async function pictures() {
await overview("overview-start", {});
await overview("overview-year", { lens: "liquidity", year: "2027" });
await overview("overview-month", { lens: "liquidity", year: "2027", month: "2027-02" });
await overview("overview-costs", { lens: "costs", year: "2027", month: "2027-03" });
await overview("overview-line", { lens: "liquidity", year: "2027", month: "2027-03", step: "fixed", category: "Housing", line: "mortgage" });

await show("budget", "dashboard");
await shoot("budget-dashboard");

// Side by side, with the scenario next to the timeline.
const whatIf = await run((folder) => window.app.plugins.plugins["money-snapshots"].snapshots("budget").find((s) => s.status === "scenario" && s.path.startsWith(folder))?.path, FOLDER);
if (!whatIf) throw new Error("The scenario is missing.");
await show("budget", "dashboard", {}, { extra: { budget: [whatIf] } });

// Open the Children category, unless an earlier run in this session left it open.
await run(() => {
	const sections = [...document.querySelectorAll(".fm-section")].filter((el) => el.textContent.startsWith("Side by side"));
	const row = [...sections[sections.length - 1].querySelectorAll(".fm-row-group")].find((el) => el.textContent.includes("Children"));
	if (row.querySelector(".fm-toggle").getAttribute("aria-expanded") !== "true") row.click();
});
await sleep(300);
await run(() => {
	const sections = [...document.querySelectorAll(".fm-section")].filter((el) => el.textContent.includes("Side by side"));
	const cockpit = document.querySelector(".fm-cockpit");
	cockpit.scrollTop += sections[sections.length - 1].getBoundingClientRect().top - cockpit.getBoundingClientRect().top - 70;
});
await shoot("side-by-side");

// Taller, so the lines are in the picture too.
const height = (px) => send("Emulation.setDeviceMetricsOverride", { width: 1180, height: px, deviceScaleFactor: 2, mobile: false });
await height(1320);
await show("budget", "snapshots", {}, { month: "2027-02", actual: false, perspective: "liquidity" });
await shoot("budget-snapshot");

// What the amount above the lines is made of, and the history behind a line.
const press = (selector, text) => run((selector, text) => [...document.querySelectorAll(selector)].find((el) => el.textContent.includes(text)).click(), selector, text);
await press(".fm-cockpit button", "Left after fixed costs");
await sleep(500);
await shoot("calculation");
await press(".fm-cockpit button", "Left after fixed costs");
await sleep(300);
await press(".fm-tag.is-type", "Internet");
await sleep(800);
await shoot("history");
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
await height(860);
await sleep(300);

await show("balance", "dashboard");
await shoot("balance-dashboard");

await show("balance", "dashboard", {}, { position: "mortgage" });
await run(() => {
	const section = [...document.querySelectorAll(".fm-section")].find((el) => el.textContent.includes("Per position"));
	const cockpit = document.querySelector(".fm-cockpit");
	cockpit.scrollTop += section.getBoundingClientRect().top - cockpit.getBoundingClientRect().top - 70;
});
await shoot("per-position");

await run(() => {
	const section = [...document.querySelectorAll(".fm-section")].find((el) => el.textContent.includes("Estimate per month"));
	const cockpit = document.querySelector(".fm-cockpit");
	cockpit.scrollTop += section.getBoundingClientRect().top - cockpit.getBoundingClientRect().top - 70;
});
await shoot("estimate");

await show("budget", "dashboard", {}, { bank: true, bankMonth: null });
await shoot("bank-dashboard");
await run(() => {
	const section = [...document.querySelectorAll(".fm-section")].find((el) => el.textContent.startsWith("Inflow and spending"));
	const cockpit = document.querySelector(".fm-cockpit");
	cockpit.scrollTop += section.getBoundingClientRect().top - cockpit.getBoundingClientRect().top - 70;
});
await shoot("bank-months");

// November against the balances of 1 November and 1 December.
await run(() => [...document.querySelectorAll(".fm-bank-months .fm-link")].find((el) => el.textContent.includes("November 2026")).click());
await sleep(500);
await run(() => {
	const section = [...document.querySelectorAll(".fm-section")].find((el) => el.textContent.startsWith("Does "));
	const cockpit = document.querySelector(".fm-cockpit");
	cockpit.scrollTop += section.getBoundingClientRect().top - cockpit.getBoundingClientRect().top - 70;
});
await shoot("adds-up");

// The actuals of November next to the forecast, with Utilities opened.
await show("budget", "snapshots", {}, { month: "2026-11", actual: true });
await run(() => {
	const row = [...document.querySelectorAll(".fm-budget-actual .fm-row-group")].find((el) => el.textContent.includes("Utilities"));
	if (row.querySelector(".fm-toggle").getAttribute("aria-expanded") !== "true") row.click();
});
await sleep(300);
await run(() => {
	const cockpit = document.querySelector(".fm-cockpit");
	cockpit.scrollTop += document.querySelector(".fm-variants").getBoundingClientRect().top - cockpit.getBoundingClientRect().top - 70;
});
await shoot("budget-actual");
}
