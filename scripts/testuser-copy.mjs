// Starts one throwaway Obsidian with this build and the invented household, for a test user.
//
//   node scripts/testuser-copy.mjs <session> <port> [1280x800 | 390x844 --phone]
//
// Linux, with Obsidian in /usr/lib/obsidian (set OBSIDIAN_ASAR and ELECTRON for another place).
// Everything lives in ~/.cache/obsidian-money-snapshots/testuser/<session>; never a vault of your own.
// Ends with the window open on the overview and a state file for the testuser skill's tu.cjs.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, openSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const [session, port, size = "1280x800"] = process.argv.slice(2);
if (!/^[\w-]+$/.test(session ?? "") || !/^\d{4,5}$/.test(port ?? "") || !/^\d+x\d+$/.test(size)) throw new Error("Usage: node scripts/testuser-copy.mjs <session> <port> [WxH] [--phone]");
const phone = process.argv.includes("--phone");
const [width, height] = size.split("x").map(Number);
const root = resolve(import.meta.dirname, "..");
const home = join(homedir(), ".cache/obsidian-money-snapshots/testuser", session);
const name = `household-${session}`;
const vault = join(home, name);
if (await fetch(`http://127.0.0.1:${port}/json`).catch(() => null)) throw new Error(`Port ${port} is in use.`);
rmSync(home, { recursive: true, force: true });
const plugin = join(vault, ".obsidian/plugins/money-snapshots");
mkdirSync(plugin, { recursive: true });
for (const folder of ["profile", "pictures"]) mkdirSync(join(home, folder));
for (const file of ["main.js", "manifest.json", "styles.css"]) copyFileSync(join(root, file), join(plugin, file));
writeFileSync(join(vault, ".obsidian/community-plugins.json"), '["money-snapshots"]');
writeFileSync(join(home, "profile/obsidian.json"), JSON.stringify({ vaults: { a1b2c3d4e5f60718: { path: vault, ts: 1767225600000, open: true } } }));
const log = openSync(join(home, "log"), "w");
const child = spawn(process.env.ELECTRON ?? "electron43", [`--remote-debugging-port=${port}`, "--ozone-platform=headless", `--user-data-dir=${join(home, "profile")}`, process.env.OBSIDIAN_ASAR ?? "/usr/lib/obsidian/app.asar"], { detached: true, stdio: ["ignore", log, log] });
child.unref();

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
/** Runs an expression in the one Obsidian window. */
async function run(expression) {
	const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page" && t.url.startsWith("app://"));
	const socket = new WebSocket(target.webSocketDebuggerUrl);
	await new Promise((done) => socket.addEventListener("open", done));
	const answer = new Promise((done) => socket.addEventListener("message", (e) => done(JSON.parse(e.data))));
	socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
	const { result } = await answer;
	socket.close();
	if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
	return { id: target.id, value: result.result.value };
}
for (let i = 0; i < 60; i++) {
	await sleep(1000);
	if (await run("!!window.app?.workspace?.layoutReady").then((r) => r.value, () => false)) break;
}
await sleep(2000);
// The question whether to trust the plugins of this throwaway vault.
await run("[...document.querySelectorAll('button')].find((b) => /Trust/.test(b.textContent))?.click()");
await sleep(3000);
// Trusting opens the settings, in a window of their own; a form would open there, out of the tester's sight.
await run(`(async () => { app.setting.close(); await app.plugins.setEnable(true); await app.plugins.enablePluginAndSave("money-snapshots"); document.querySelectorAll(".modal-container").forEach((e) => e.remove()); })()`);
await sleep(2000);
const filled = spawnSync(process.execPath, [join(root, "scripts/screenshots.mjs"), "--vault", name, "--port", port, "--out", join(home, "pictures")], { encoding: "utf8" });
if (!/Made \d+ snapshots/.test(filled.stdout)) throw new Error(filled.stderr || filled.stdout);
await run(`(() => { const w = window.electronWindow; w.setMinimumSize(200, 200); w.setContentSize(${width}, ${height}); })()`);
if (phone) {
	await run("void setTimeout(() => app.emulateMobile(true), 100)");
	await sleep(8000);
}
const windows = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === "page");
if (windows.length !== 1) throw new Error(`Expected one window, found ${windows.map((t) => t.title).join(", ")}`);
const { id, value } = await run(`(async () => {
	document.querySelectorAll(".modal-container").forEach((e) => e.remove());
	app.workspace.leftSplit.collapse();
	await app.plugins.plugins["money-snapshots"].openCockpit("budget");
	const leaf = app.workspace.getLeavesOfType("money-snapshots-cockpit")[0];
	await leaf.setViewState({ type: "money-snapshots-cockpit", active: true, state: { overview: true, nav: {}, kind: "budget", screen: "snapshots", selected: {}, extra: {}, bank: false, month: null, actual: false, perspective: "liquidity" } });
	await new Promise((done) => setTimeout(done, 500));
	document.querySelector(".fm-cockpit").scrollTop = 0;
	return innerWidth + "x" + innerHeight;
})()`);
const state = join(process.env.TU_HOME ?? join(homedir(), ".cache/testuser/sessions"), session);
mkdirSync(join(state, "shots"), { recursive: true });
writeFileSync(join(state, "state.json"), JSON.stringify({ port: Number(port), pid: child.pid, size, step: 0, tab: id }));
console.log(`${session}: ${value} on port ${port}, vault ${vault}`);
