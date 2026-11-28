/**
 * v4.0: LockedIn's own updater for macOS (DECISIONS V-111). Jiven, 28 Nov:
 * "have updates work with one click", with no Apple Developer membership.
 * The engine's Mac updater installs only into an app signed with a Developer
 * ID, so LockedIn downloads, checks and swaps the app itself.
 *
 * These tests run the updater with a made-up release and stand-ins for the
 * macOS commands. The real thing (two packaged builds, one updating to the
 * other) is recorded in docs/companion/VERSIONS.md.
 */

import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

const require = createRequire(import.meta.url);
const { createMacUpdater, isNewer, parseManifest, bundlePath, blockedReason, SWAP_SCRIPT, BUNDLE_ID, DEFAULT_FEED } = require("../electron/mac-updater.cjs") as {
	createMacUpdater: (o: Record<string, unknown>) => { on(e: string, f: (v?: unknown) => void): unknown; checkForUpdates(): Promise<{ version: string | null } | null>; quitAndInstall(): void; setFeedURL(o: { url: string }): void; staged(): string | null; autoInstallOnAppQuit: boolean };
	isNewer: (a: string, b: string) => boolean;
	parseManifest: (v: unknown) => { version: string; file: string; sha256: string; size: number } | null;
	bundlePath: (p: string) => string | null;
	blockedReason: (p: string | null, writable?: (d: string) => boolean) => string | null;
	SWAP_SCRIPT: string; BUNDLE_ID: string; DEFAULT_FEED: string;
};

describe("which version is the later one", () => {
	const cases: Array<[string, string, boolean]> = [
		["4.0.0", "4.0.1", true],
		["4.0.1", "4.0.0", false],
		["4.0.0", "4.0.0", false],
		["4.0.9", "4.0.10", true],
		["4.9.0", "5.0.0", true],
		["4.0.0-rc.1", "4.0.0-rc.2", true],
		["4.0.0-rc.9", "4.0.0-rc.10", true],
		["4.0.0-rc.2", "4.0.0", true],
		["4.0.0", "4.0.0-rc.2", false],
		["4.0.0", "v4.0.1", true],
		["4.0.0", "latest", false],
		["4.0.0", "", false],
	];
	for (const [current, next, expected] of cases) it(`${current || '""'} → ${next || '""'}: ${expected ? "update" : "stay"}`, () => assert.equal(isNewer(current, next), expected));
});

describe("what a release must say before anything is downloaded", () => {
	const good = { version: "4.0.1", file: "LockedIn-4.0.1-mac-arm64.zip", sha256: "a".repeat(64), size: 1000 };
	const cases: Array<[string, unknown, boolean]> = [
		["a version, a ZIP, its checksum and its size", good, true],
		["a file name that climbs out of the folder", { ...good, file: "../../LockedIn.zip" }, false],
		["a file with a path in it", { ...good, file: "x/LockedIn.zip" }, false],
		["a web address in place of a file name", { ...good, file: "https://example.com/a.zip" }, false],
		["something that is not a ZIP", { ...good, file: "LockedIn.dmg" }, false],
		["a checksum that is not a SHA-256", { ...good, sha256: "abc" }, false],
		["no size", { ...good, size: 0 }, false],
		["a size past one gigabyte", { ...good, size: 2 * 1024 ** 3 }, false],
		["a version that is not one", { ...good, version: "newest" }, false],
		["not a release at all", "<html>Not Found</html>", false],
		["nothing", null, false],
	];
	for (const [name, value, ok] of cases) it(name, () => assert.equal(parseManifest(value) !== null, ok));
});

describe("where the app must be to be replaced", () => {
	it("the app is the .app this program runs from", () => {
		assert.equal(bundlePath("/Applications/LockedIn.app/Contents/MacOS/LockedIn"), "/Applications/LockedIn.app");
		assert.equal(bundlePath("/usr/local/bin/electron"), null);
	});
	const cases: Array<[string, string | null, boolean, string | null]> = [
		["in Applications", "/Applications/LockedIn.app", true, null],
		["in the user's own Applications", "/Users/s/Applications/LockedIn.app", true, null],
		["run from the disk image", "/Volumes/LockedIn 4.0.0/LockedIn.app", true, "disk-image"],
		["never moved out of Downloads, so macOS runs a hidden copy", "/private/var/folders/ab/T/AppTranslocation/1F/d/LockedIn.app", true, "translocated"],
		["in a folder this user cannot write to", "/Applications/LockedIn.app", false, "read-only"],
		["not an app (a developer's run)", null, true, "not-an-app"],
	];
	for (const [name, where, writable, expected] of cases) it(name, () => assert.equal(blockedReason(where, () => writable), expected));
});

/** A made-up release, a made-up Mac, and a record of what the updater did. */
function world(opts: { current?: string; version?: string; bytes?: Buffer; sha256?: string; size?: number; feedStatus?: number; foundId?: string; foundVersion?: string; blocked?: string | null } = {}) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lockedin-update-"));
	const bytes = opts.bytes ?? Buffer.from("the new app, zipped ".repeat(200));
	const version = opts.version ?? "4.0.1";
	const manifest = { version, file: `LockedIn-${version}-mac-arm64.zip`, sha256: opts.sha256 ?? crypto.createHash("sha256").update(bytes).digest("hex"), size: opts.size ?? bytes.length };
	const asked: string[] = [];
	const spawned: { file: string; args: string[]; options: unknown }[] = [];
	const events: string[] = [];
	const quit = { handlers: [] as (() => void)[], called: 0 };
	const app = { getVersion: () => opts.current ?? "4.0.0", on: (e: string, f: () => void) => { if (e === "will-quit") quit.handlers.push(f); }, quit: () => { quit.called++; for (const f of quit.handlers) f(); } };
	const updater = createMacUpdater({
		app, updatesDir: path.join(dir, "updates"), arch: "arm64", execPath: "/Applications/LockedIn.app/Contents/MacOS/LockedIn",
		deps: {
			fetch: async (url: string) => {
				asked.push(url);
				if (url.endsWith(".json")) return new Response(JSON.stringify(manifest), { status: opts.feedStatus ?? 200 });
				return new Response(new Uint8Array(bytes), { status: 200 });
			},
			unpack: async (_zip: string, into: string) => { fs.mkdirSync(path.join(into, "LockedIn.app"), { recursive: true }); },
			inspect: async () => ({ id: opts.foundId ?? BUNDLE_ID, version: opts.foundVersion ?? version }),
			spawn: (file: string, args: string[], options: unknown) => { spawned.push({ file, args, options }); return { unref() {} }; },
			blockedReason: () => opts.blocked ?? null,
		},
	});
	for (const e of ["checking-for-update", "update-available", "update-not-available", "update-downloaded", "update-blocked", "error"]) updater.on(e, (v) => events.push(e === "error" ? `error: ${(v as Error).message}` : e));
	return { updater, asked, spawned, events, quit, dir, manifest };
}

describe("checking and downloading", () => {
	it("asks LockedIn's own latest release for this kind of Mac", async () => {
		const w = world();
		await w.updater.checkForUpdates();
		assert.equal(w.asked[0], `${DEFAULT_FEED}/latest-mac-arm64.json`);
		assert.match(DEFAULT_FEED, /^https:\/\/github\.com\/Jiven-Chana\/lockedin-companion\/releases\/latest\/download$/);
	});
	it("a newer version is downloaded, checked and kept ready", async () => {
		const w = world();
		const r = await w.updater.checkForUpdates();
		assert.deepEqual(w.events, ["checking-for-update", "update-available", "update-downloaded"]);
		assert.deepEqual([r?.version, w.updater.staged()], ["4.0.1", "4.0.1"]);
		assert.ok(fs.existsSync(path.join(w.dir, "updates", "LockedIn-4.0.1", "LockedIn.app")));
		assert.ok(!fs.existsSync(path.join(w.dir, "updates", w.manifest.file)), "the ZIP is not kept once unpacked");
	});
	it("the same version, or an older one, downloads nothing", async () => {
		for (const version of ["4.0.0", "3.9.9"]) {
			const w = world({ version });
			await w.updater.checkForUpdates();
			assert.deepEqual([w.events, w.asked.length, w.updater.staged()], [["checking-for-update", "update-not-available"], 1, null]);
		}
	});
	it("no release yet is not a fault", async () => {
		const w = world({ feedStatus: 404 });
		await w.updater.checkForUpdates();
		assert.deepEqual(w.events, ["checking-for-update", "update-not-available"]);
	});
	it("a second check does not download what is already waiting", async () => {
		const w = world();
		await w.updater.checkForUpdates();
		await w.updater.checkForUpdates();
		assert.equal(w.asked.filter((u) => u.endsWith(".zip")).length, 1);
	});

	const refused: Array<[string, Parameters<typeof world>[0], RegExp]> = [
		["a download that does not match the checksum", { sha256: "b".repeat(64) }, /checksum/],
		["a download cut short", { size: 99999 }, /stopped at/],
		["a download longer than the release says", { size: 10 }, /larger than/],
		["an app that is not LockedIn", { foundId: "com.example.other" }, /not LockedIn/],
		["an app of another version than the one promised", { foundVersion: "9.9.9" }, /is version 9\.9\.9/],
		["a feed that fails", { feedStatus: 500 }, /answered 500/],
	];
	for (const [name, opts, message] of refused) {
		it(`refuses ${name}, and says why`, async () => {
			const w = world(opts);
			assert.equal(await w.updater.checkForUpdates(), null, "a failure is reported, never thrown");
			assert.match(w.events.at(-1)!, message);
			assert.equal(w.updater.staged(), null);
			w.updater.quitAndInstall();
			assert.deepEqual([w.spawned.length, w.quit.called], [0, 0], "nothing is installed and the app is not quit");
		});
	}

	it("a copy that cannot be replaced is told, and downloads nothing", async () => {
		const w = world({ blocked: "translocated" });
		await w.updater.checkForUpdates();
		assert.deepEqual([w.events, w.asked.length], [["checking-for-update", "update-blocked"], 1]);
	});
	it("the feed can be pointed elsewhere for a rehearsal", async () => {
		const w = world();
		w.updater.setFeedURL({ url: "http://127.0.0.1:8099/feed/" });
		await w.updater.checkForUpdates();
		assert.deepEqual(w.asked, ["http://127.0.0.1:8099/feed/latest-mac-arm64.json", "http://127.0.0.1:8099/feed/LockedIn-4.0.1-mac-arm64.zip"]);
	});
});

describe("installing", () => {
	it("one click: the swap is started for when the app has gone, and the app quits", async () => {
		const w = world();
		await w.updater.checkForUpdates();
		w.updater.quitAndInstall();
		assert.equal(w.quit.called, 1);
		assert.equal(w.spawned.length, 1, "started once, though quitting also asks");
		const { file, args, options } = w.spawned[0]!;
		assert.equal(file, "/bin/sh");
		assert.deepEqual([args[0], args[1], args[2]], ["-c", SWAP_SCRIPT, "lockedin-update"]);
		assert.deepEqual(args.slice(3), [String(process.pid), path.join(w.dir, "updates", "LockedIn-4.0.1", "LockedIn.app"), "/Applications/LockedIn.app", "1"]);
		assert.deepEqual(options, { detached: true, stdio: "ignore" });
	});
	it("quitting the ordinary way installs it too, without opening the app again", async () => {
		const w = world();
		await w.updater.checkForUpdates();
		w.quit.handlers.forEach((f) => f());
		assert.equal(w.spawned[0]!.args.at(-1), "0");
	});
	it("with nothing downloaded, neither does anything", () => {
		const w = world();
		w.updater.quitAndInstall();
		w.quit.handlers.forEach((f) => f());
		assert.deepEqual([w.spawned.length, w.quit.called], [0, 0]);
	});
	it("the swap takes its paths as arguments, waits for the app to quit, and puts the old app back if the new one will not go in", () => {
		assert.ok(!/LockedIn|Applications/.test(SWAP_SCRIPT), "no path is written into the script");
		assert.match(SWAP_SCRIPT, /while kill -0 "\$PID"/);
		assert.match(SWAP_SCRIPT, /if mv "\$STAGED" "\$TARGET"; then rm -rf "\$OLD"; else mv "\$OLD" "\$TARGET"; fi/);
		assert.match(SWAP_SCRIPT, /if \[ "\$RELAUNCH" = "1" \]; then open "\$TARGET"; fi/);
	});
});

describe("the shell uses it on a Mac only", () => {
	const main = fs.readFileSync(path.join(import.meta.dirname, "..", "electron", "main.cjs"), "utf-8");
	it("macOS: LockedIn's updater; Windows and Linux: the engine's", () => {
		assert.match(main, /process\.platform === "darwin"\s+\? require\("\.\/mac-updater\.cjs"\)\.createMacUpdater\(\{ app, updatesDir: path\.join\(app\.getPath\("userData"\), "updates"\) \}\)\s+: require\("electron-updater"\)\.autoUpdater/);
	});
	it("a copy that cannot be replaced is reported to the screens as blocked", () => {
		assert.match(main, /autoUpdater\.on\("update-blocked", \(info\) => reportUpdateStatus\("blocked", info\?\.version\)\);/);
	});
});
