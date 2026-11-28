"use strict";
/*
 * LockedIn's own updater for macOS (v4.0, DECISIONS V-111).
 *
 * WHY THIS EXISTS. The engine updates a Mac through Squirrel.Mac, which only
 * installs into an app signed with an Apple Developer ID. LockedIn has no
 * Developer ID (V-105: nothing is signed with a certificate), so on a Mac
 * that updater can do nothing. Jiven, 28 Nov: "have updates work with one
 * click", at no cost. So LockedIn fetches, checks and swaps the app itself.
 *
 * WHAT IT DOES.
 *   1. Check: read `latest-mac-<arch>.json` from the latest published
 *      release: { version, file, sha256, size }. Newer than this app? Go on.
 *   2. Download `file` (the ZIP of the .app) into the user's data folder,
 *      and refuse it unless its size and SHA-256 match the manifest.
 *   3. Unpack with `ditto` (keeps the bundle's signature intact) and refuse
 *      it unless it is LockedIn (bundle id), is the version promised, and
 *      its ad-hoc signature verifies. Now it is "downloaded": one click on
 *      "Restart to update" installs it, and so does quitting.
 *   4. Install: a small shell script, started as the app quits, waits for
 *      this process to end, moves the old app aside, moves the new one into
 *      its place, and opens it. If the move fails the old app is put back.
 *
 * WHAT IT DOES NOT DO. It cannot prove who made the update: with no
 * certificate there is nothing to check a publisher against. The checksum
 * comes from the same GitHub release as the download, over HTTPS, so it
 * guards against a broken or cut-short download, not against someone who
 * controls the release. That limit is the price of V-105 and is written
 * down in DECISIONS.md.
 *
 * WHERE IT CANNOT WORK. An app run straight from the disk image, or one
 * macOS has "translocated" because it was never moved out of Downloads,
 * sits on a read-only path and cannot be replaced. Then it says so
 * ("blocked") and the screen offers the download page instead.
 *
 * It has the few methods of electron-updater that electron/main.cjs uses
 * (on, checkForUpdates, quitAndInstall, setFeedURL, logger, the two auto
 * flags), so the shell treats both updaters alike. Never throws to its
 * caller: every failure is an "error" event and a log line.
 */
const { EventEmitter } = require("node:events");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFile, spawn: realSpawn } = require("node:child_process");

const BUNDLE_ID = "com.lockedin.companion";
const DEFAULT_FEED = "https://github.com/Jiven-Chana/lockedin-companion/releases/latest/download";
/** A release can only be larger than this by mistake. */
const MAX_BYTES = 1024 * 1024 * 1024;

/** "4.0.1" against "4.0.0", or "4.0.0-rc.2" against "4.0.0-rc.1": true when `next` is the later version. */
function isNewer(current, next) {
	const parse = (v) => {
		const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(v).trim());
		return m ? { main: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split(".") : null } : null;
	};
	const a = parse(current);
	const b = parse(next);
	if (!a || !b) return false;
	for (let i = 0; i < 3; i++) if (a.main[i] !== b.main[i]) return b.main[i] > a.main[i];
	if (!a.pre || !b.pre) return !!a.pre && !b.pre; // a release is later than its own pre-releases
	for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
		const x = a.pre[i];
		const y = b.pre[i];
		if (x === undefined || y === undefined) return y !== undefined;
		if (x === y) continue;
		const nx = /^\d+$/.test(x);
		const ny = /^\d+$/.test(y);
		if (nx && ny) return Number(y) > Number(x);
		if (nx !== ny) return nx; // a number comes before a word
		return y > x;
	}
	return false;
}

/** The manifest as it must be, or null: a version, a plain ZIP file name with no path in it, a SHA-256 and a size. */
function parseManifest(value) {
	const m = value && typeof value === "object" ? value : null;
	if (!m) return null;
	const { version, file, sha256, size } = m;
	if (typeof version !== "string" || !/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) return null;
	if (typeof file !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/.test(file)) return null;
	if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) return null;
	if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_BYTES) return null;
	return { version, file, sha256, size };
}

/** The .app this process runs from: <...>/LockedIn.app, three levels above Contents/MacOS/LockedIn. */
function bundlePath(execPath) {
	const app = path.resolve(execPath, "..", "..", "..");
	return app.endsWith(".app") ? app : null;
}

/** Why the app where it is cannot be replaced, or null when it can. */
function blockedReason(appPath, writable = (dir) => { try { fs.accessSync(dir, fs.constants.W_OK); return true; } catch { return false; } }) {
	if (!appPath) return "not-an-app";
	if (appPath.includes("/AppTranslocation/")) return "translocated";
	if (appPath.startsWith("/Volumes/")) return "disk-image";
	if (!writable(path.dirname(appPath))) return "read-only";
	return null;
}

/**
 * The swap, as a shell script with every value passed as an argument and
 * none written into the text: wait for the app to quit, move it aside, move
 * the new one in, and put the old one back if that fails.
 */
const SWAP_SCRIPT = [
	'PID="$1"; STAGED="$2"; TARGET="$3"; RELAUNCH="$4"',
	'i=0; while kill -0 "$PID" 2>/dev/null && [ "$i" -lt 300 ]; do sleep 0.2; i=$((i+1)); done',
	'OLD="$TARGET.replaced-$$"',
	'if mv "$TARGET" "$OLD"; then',
	'  if mv "$STAGED" "$TARGET"; then rm -rf "$OLD"; else mv "$OLD" "$TARGET"; fi',
	"fi",
	'if [ "$RELAUNCH" = "1" ]; then open "$TARGET"; fi',
].join("\n");

function run(file, args) {
	return new Promise((resolve, reject) => {
		execFile(file, args, { timeout: 120000, maxBuffer: 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(String(stdout))));
	});
}

/**
 * `deps` are the things a test replaces: fetch, the commands that unpack and
 * check an app, spawn, and where the running app is.
 */
function createMacUpdater({ app, updatesDir, arch = process.arch, execPath = process.execPath, deps = {} }) {
	const fetchFn = deps.fetch ?? globalThis.fetch;
	const spawn = deps.spawn ?? realSpawn;
	const unpack = deps.unpack ?? ((zip, into) => run("/usr/bin/ditto", ["-x", "-k", zip, into]));
	const inspect = deps.inspect ?? (async (appDir) => {
		const plist = path.join(appDir, "Contents", "Info.plist");
		const read = async (key) => (await run("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", plist])).trim();
		await run("/usr/bin/codesign", ["--verify", "--deep", "--strict", appDir]);
		return { id: await read("CFBundleIdentifier"), version: await read("CFBundleShortVersionString") };
	});
	const blocked = deps.blockedReason ?? blockedReason;

	const emitter = new EventEmitter();
	let feed = DEFAULT_FEED;
	let staged = null; // { version, appDir }
	let working = null; // the check in flight, so two never run at once
	let installing = false;
	const updater = {
		autoDownload: true,
		autoInstallOnAppQuit: true,
		logger: { info() {}, warn() {}, error() {} },
		on: (event, listener) => { emitter.on(event, listener); return updater; },
		setFeedURL: (options) => { if (options && typeof options.url === "string") feed = options.url.replace(/\/+$/, ""); },
		checkForUpdates,
		quitAndInstall,
		/** For the shell: is a downloaded update waiting? */
		staged: () => staged?.version ?? null,
	};
	const emit = (event, value) => { try { emitter.emit(event, value); } catch { /* a listener's fault is not the updater's */ } };
	// An "error" event with no listener would throw; the updater never throws.
	emitter.on("error", () => {});

	async function download(manifest) {
		fs.mkdirSync(updatesDir, { recursive: true });
		// Old downloads and unpacked apps go first: one update is kept at most.
		for (const name of fs.readdirSync(updatesDir)) fs.rmSync(path.join(updatesDir, name), { recursive: true, force: true });
		const zip = path.join(updatesDir, manifest.file);
		const response = await fetchFn(`${feed}/${manifest.file}`, { redirect: "follow" });
		if (!response.ok || !response.body) throw new Error(`the download answered ${response.status}`);
		const hash = crypto.createHash("sha256");
		const out = fs.createWriteStream(zip);
		let bytes = 0;
		try {
			for await (const chunk of response.body) {
				bytes += chunk.length;
				if (bytes > manifest.size) throw new Error("the download is larger than the release says");
				hash.update(chunk);
				if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve));
			}
		} finally {
			await new Promise((resolve) => out.end(resolve));
		}
		if (bytes !== manifest.size) throw new Error(`the download stopped at ${bytes} of ${manifest.size} bytes`);
		if (hash.digest("hex") !== manifest.sha256) throw new Error("the download does not match the release's checksum");
		const dir = path.join(updatesDir, `LockedIn-${manifest.version}`);
		fs.mkdirSync(dir, { recursive: true });
		await unpack(zip, dir);
		fs.rmSync(zip, { force: true });
		const name = fs.readdirSync(dir).find((n) => n.endsWith(".app"));
		if (!name) throw new Error("the download has no app in it");
		const appDir = path.join(dir, name);
		const found = await inspect(appDir);
		if (found.id !== BUNDLE_ID) throw new Error("the download is not LockedIn");
		if (found.version !== manifest.version) throw new Error(`the download is version ${found.version}, not ${manifest.version}`);
		return appDir;
	}

	async function check() {
		emit("checking-for-update");
		const response = await fetchFn(`${feed}/latest-mac-${arch}.json`, { redirect: "follow", headers: { accept: "application/json" } });
		// No release yet, or none for this kind of Mac: nothing newer, and not a fault.
		if (response.status === 404) { emit("update-not-available"); return { version: null }; }
		if (!response.ok) throw new Error(`the update feed answered ${response.status}`);
		const manifest = parseManifest(await response.json());
		if (!manifest) throw new Error("the update feed is not one LockedIn can read");
		if (!isNewer(app.getVersion(), manifest.version)) { emit("update-not-available"); return { version: manifest.version }; }
		if (staged?.version === manifest.version) { emit("update-downloaded", { version: manifest.version }); return { version: manifest.version }; }
		const reason = blocked(bundlePath(execPath));
		if (reason) {
			updater.logger.warn(`version ${manifest.version} is out, but this copy cannot be replaced (${reason})`);
			emit("update-blocked", { version: manifest.version, reason });
			return { version: manifest.version };
		}
		emit("update-available", { version: manifest.version });
		const appDir = await download(manifest);
		staged = { version: manifest.version, appDir };
		updater.logger.info(`version ${manifest.version} downloaded and checked`);
		emit("update-downloaded", { version: manifest.version });
		return { version: manifest.version };
	}

	function checkForUpdates() {
		if (!working) {
			working = check()
				.catch((err) => {
					updater.logger.error(err?.message ?? String(err));
					emit("error", err instanceof Error ? err : new Error(String(err)));
					return null;
				})
				.finally(() => { working = null; });
		}
		return working;
	}

	/** Start the swap for when this process has gone. Returns false when there is nothing to install, or nowhere to put it. */
	function install(relaunch) {
		if (!staged || installing) return false;
		const target = bundlePath(execPath);
		const reason = blocked(target);
		if (reason) {
			emit("update-blocked", { version: staged.version, reason });
			return false;
		}
		installing = true;
		try {
			const child = spawn("/bin/sh", ["-c", SWAP_SCRIPT, "lockedin-update", String(process.pid), staged.appDir, target, relaunch ? "1" : "0"], { detached: true, stdio: "ignore" });
			child.unref?.();
			updater.logger.info(`installing version ${staged.version} as the app quits`);
			return true;
		} catch (err) {
			installing = false;
			updater.logger.error(`could not start the install: ${err?.message ?? err}`);
			emit("error", err instanceof Error ? err : new Error(String(err)));
			return false;
		}
	}

	function quitAndInstall() {
		if (install(true)) app.quit();
	}

	// A downloaded update goes in when the app is quit, without reopening it.
	app.on?.("will-quit", () => { if (updater.autoInstallOnAppQuit) install(false); });

	return updater;
}

module.exports = { createMacUpdater, isNewer, parseManifest, bundlePath, blockedReason, SWAP_SCRIPT, BUNDLE_ID, DEFAULT_FEED };
