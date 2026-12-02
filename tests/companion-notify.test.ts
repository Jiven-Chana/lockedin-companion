/**
 * v4.2, notifications on the laptop (V-125). Jiven, 1 Dec: "notifications on
 * this laptop do not work."
 *
 * Found: the desktop shell compared the page's address (which it is given
 * with a trailing slash) with its own (without one), and did not list
 * notifications among the permissions it allows, so the page was always told
 * "denied". And the "On this laptop" switch, with Today's dismissed cards,
 * was kept in the browser's storage, which the desktop app loses at every
 * start because it opens on a new port.
 *
 * Tried on a copy of the installed 4.1.0 app with the shell's check put
 * right, 1 Dec: the page was told "granted", the notification was shown,
 * and macOS asked its own "allow notifications?" question for
 * com.lockedin.companion. The app cannot read the answer to that question.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
	NOTIFY_COPY,
	STARTER_CARDS,
	announceOnce,
	cleanDismissedCards,
	laptopNotifies,
	notifyHelp,
	notifyPlace,
	notifyRefusal,
	type NotifyPermission,
	type NotifyPlace,
} from "../src/core/companion/index.ts";
import { ManualClock } from "../src/server/companion/clock.ts";
import { CompanionContent } from "../src/server/companion/content.ts";
import { ScriptedEngine } from "../src/server/companion/engines/scripted.ts";
import { CompanionService } from "../src/server/companion/service.ts";
import { CompanionStore } from "../src/server/companion/store.ts";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");
const CONTENT = path.join(ROOT, "companion", "content");

function setup() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "companion-notify-"));
	const store = new CompanionStore(dir);
	const content = new CompanionContent(store, CONTENT);
	const clock = new ManualClock(new Date(2026, 10, 17, 10));
	const scripted = new ScriptedEngine((id) => content.scriptedSet(id));
	const svc = new CompanionService({ store, content, clock, clockControl: { set: (t) => clock.set(t), reset: () => undefined }, engines: { scripted, learnharness: scripted }, defaultEngine: "scripted" });
	return { svc, store, dir };
}

describe("where the page is running", () => {
	const cases: [string, string | null | undefined, NotifyPlace][] = [
		["a browser tab (no shell)", undefined, "browser"],
		["a browser tab (null)", null, "browser"],
		["the desktop app on a Mac", "darwin", "mac"],
		["the desktop app on Windows", "win32", "windows"],
		["the desktop app on Linux", "linux", "linux"],
		["the desktop app on a system it has no words for", "freebsd", "linux"],
	];
	for (const [name, platform, place] of cases) it(name, () => assert.equal(notifyPlace(platform), place));
});

describe("when the laptop shows a real notification", () => {
	const cases: [string, { pref: boolean | undefined; permission: NotifyPermission; phonePaired: boolean }, boolean][] = [
		["switched on and allowed", { pref: true, permission: "granted", phonePaired: false }, true],
		["never switched on (an old profile has no answer)", { pref: undefined, permission: "granted", phonePaired: false }, false],
		["switched off", { pref: false, permission: "granted", phonePaired: false }, false],
		["switched on, but this browser was never asked", { pref: true, permission: "default", phonePaired: false }, false],
		["switched on, refused here", { pref: true, permission: "denied", phonePaired: false }, false],
		["switched on, where there are no notifications at all", { pref: true, permission: "unsupported", phonePaired: false }, false],
		// §5.2 item 5, V-44: with a phone paired the phone has the notification and the laptop shows the card only.
		["switched on and allowed, with a phone paired", { pref: true, permission: "granted", phonePaired: true }, false],
	];
	for (const [name, input, want] of cases) it(name, () => assert.equal(laptopNotifies(input), want));
});

describe("a nudge is announced at most once (found in review)", () => {
	it("the first time it is seen, when the laptop may", () => {
		const seen = new Set<string>();
		assert.equal(announceOnce(seen, "n1", true), true);
		assert.equal(announceOnce(seen, "n1", true), false, "the next tick does not announce it again");
		assert.equal(announceOnce(seen, "n2", true), true);
	});
	it("one already on the screen while the switch was off is not announced when the switch is turned on", () => {
		const seen = new Set<string>();
		assert.equal(announceOnce(seen, "n1", false), false);
		// The switch is turned on in Me, and the shell ticks again at once.
		assert.equal(announceOnce(seen, "n1", true), false);
		// The next nudge is announced.
		assert.equal(announceOnce(seen, "n2", true), true);
	});
});

describe("the words", () => {
	it("switching on sends one notification, so the system asks its question when the student expects it", () => {
		assert.equal(NOTIFY_COPY.confirm.title, "LockedIn");
		assert.equal(NOTIFY_COPY.confirm.body, "Notifications are on. A question will arrive like this.");
		assert.equal(NOTIFY_COPY.confirm.bodyPhone, "Notifications are on. With your phone paired, questions go to your phone.");
	});
	it("the desktop app says where to turn it on, because it cannot read the system's answer", () => {
		assert.equal(notifyHelp("mac", true), "Nothing appeared? Turn LockedIn on in System Settings, Notifications.");
		assert.equal(notifyHelp("windows", true), "Nothing appeared? Turn LockedIn on in Settings, System, Notifications.");
		assert.equal(notifyHelp("linux", true), "Nothing appeared? Turn LockedIn on in your system's notification settings.");
	});
	it("no help while it is off, and none in a browser, which does say when it refuses", () => {
		for (const place of ["mac", "windows", "linux", "browser"] as const) assert.equal(notifyHelp(place, false), null);
		assert.equal(notifyHelp("browser", true), null);
	});
	it("a refusal is said for the place it happened in: the desktop app never speaks of browser settings", () => {
		assert.equal(notifyRefusal("browser", "denied"), "Notifications are blocked for this site in your browser settings.");
		assert.equal(notifyRefusal("mac", "denied"), "Notifications for LockedIn are switched off on this computer. Turn them on in System Settings, Notifications, LockedIn.");
		assert.equal(notifyRefusal("windows", "denied"), "Notifications for LockedIn are switched off on this computer. Turn them on in Settings, System, Notifications.");
		assert.equal(notifyRefusal("linux", "default"), "Notifications for LockedIn are switched off on this computer. Turn them on in your system's notification settings.");
		for (const place of ["mac", "windows", "linux"] as const) assert.doesNotMatch(notifyRefusal(place, "denied")!, /browser|site/);
		assert.equal(notifyRefusal("browser", "unsupported"), "This browser can't show notifications.");
		assert.equal(notifyRefusal("mac", "granted"), null);
	});
	it("with a phone paired, Me says where the notification goes", () => {
		assert.equal(NOTIFY_COPY.phonePaired, "Your phone is paired, so it gets the notification and this laptop shows the card only.");
	});
});

describe("the switch and the dismissed cards are kept in the profile", () => {
	it("a profile made before v4.2 has neither, which reads as off and nothing dismissed", () => {
		const { svc } = setup();
		const p = svc.onboard({}).profile;
		assert.equal(p.prefs.laptopNotify, undefined);
		assert.equal(p.prefs.dismissedCards, undefined);
		assert.equal(laptopNotifies({ pref: p.prefs.laptopNotify, permission: "granted", phonePaired: false }), false);
	});
	it("the switch is saved, read back by a new service on the same folder, and logged", () => {
		const { svc, store, dir } = setup();
		svc.onboard({});
		assert.equal(svc.updateProfile({ prefs: { laptopNotify: true } }).prefs.laptopNotify, true);
		// What a restart of the desktop app reads: the file, not the browser's storage.
		assert.equal(new CompanionStore(dir).profile()?.prefs.laptopNotify, true);
		assert.equal(svc.updateProfile({ prefs: { laptopNotify: false } }).prefs.laptopNotify, false);
		const logged = store.events().filter((e) => e.type === "settings_changed");
		assert.deepEqual(logged.map((e) => (e.data as { changed: string[] }).changed), [["prefs.laptopNotify"], ["prefs.laptopNotify"]]);
	});
	it("only true or false is accepted for the switch", () => {
		const { svc } = setup();
		svc.onboard({});
		for (const bad of ["yes", 1, null]) assert.throws(() => svc.updateProfile({ prefs: { laptopNotify: bad as never } }), /laptopNotify must be true or false/);
	});
	it("dismissed cards are saved by name, once each, in the order of the list", () => {
		const { svc, dir } = setup();
		svc.onboard({});
		assert.deepEqual(svc.updateProfile({ prefs: { dismissedCards: ["plan"] } }).prefs.dismissedCards, ["plan"]);
		assert.deepEqual(svc.updateProfile({ prefs: { dismissedCards: ["phone", "plan", "phone", "slides"] } }).prefs.dismissedCards, ["slides", "plan", "phone"]);
		assert.deepEqual(new CompanionStore(dir).profile()?.prefs.dismissedCards, ["slides", "plan", "phone"]);
	});
	it("a card LockedIn does not have, or something that is not a list, is refused", () => {
		const { svc } = setup();
		svc.onboard({});
		assert.throws(() => svc.updateProfile({ prefs: { dismissedCards: ["streak"] as never } }), /dismissedCards/);
		assert.throws(() => svc.updateProfile({ prefs: { dismissedCards: "plan" as never } }), /dismissedCards/);
		assert.equal(cleanDismissedCards(["plan", 3]), null);
		assert.deepEqual(cleanDismissedCards([]), []);
		assert.deepEqual([...STARTER_CARDS], ["slides", "plan", "phone"]);
	});
	it("the other settings are untouched by either", () => {
		const { svc } = setup();
		const before = svc.onboard({}).profile.prefs;
		const after = svc.updateProfile({ prefs: { laptopNotify: true, dismissedCards: ["plan"] } }).prefs;
		assert.deepEqual({ ...after, laptopNotify: undefined, dismissedCards: undefined }, { ...before, laptopNotify: undefined, dismissedCards: undefined });
	});
});

describe("the desktop shell lets LockedIn's own page ask", () => {
	const main = read("electron/main.cjs");
	it("notifications are among the permissions it allows", () => {
		const list = /const allowedPermissions = new Set\(\[([^\]]*)\]\)/.exec(main)?.[1] ?? "";
		assert.match(list, /"notifications"/);
		// Still deny by default: nothing else was added with it.
		assert.deepEqual(list.split(",").map((s) => s.trim().replace(/"/g, "")).sort(), ["clipboard-sanitized-write", "local-fonts", "media", "notifications"]);
	});
	it("the check compares origins, not strings: the shell is given the page's address with a trailing slash", () => {
		// Seen in the app's own log, 1 Dec: origin="http://127.0.0.1:49743/" against allowed="http://127.0.0.1:49743".
		const check = /setPermissionCheckHandler\(\(([^)]*)\) => \{([\s\S]*?)\n\t\}\);/.exec(main)?.[2] ?? "";
		assert.match(check, /new URL\(origin\)\.origin === allowedOrigin\(\)/);
		assert.match(check, /permission === "notifications"/, "only notifications: the other permissions keep the engine's own check");
	});
	it("on Windows the app names itself to the system, which its notifications need", () => {
		assert.match(main, /process\.platform === "win32"[\s\S]{0,200}app\.setAppUserModelId\("com\.lockedin\.companion"\)/);
		assert.match(read("electron-builder.yml"), /^appId: com\.lockedin\.companion$/m);
	});
	it("the change is listed in NOTICE", () => {
		assert.match(read("NOTICE"), /electron\/main\.cjs[^\n]*\n(?:[^\n]*\n){0,6}?[^\n]*notification/i);
	});
});

describe("the screens", () => {
	const shell = read("components/lockedin/shell.tsx");
	const me = read("components/lockedin/screens/me.tsx");
	const session = read("components/lockedin/screens/session.tsx");
	const today = read("components/lockedin/screens/today.tsx");
	it("nothing keeps the switch or the dismissed cards in the browser's storage any more", () => {
		for (const [name, src] of [["shell", shell], ["me", me], ["session", session], ["today", today], ["hooks", read("components/lockedin/hooks.ts")]] as const) {
			assert.doesNotMatch(src, /li-notify|li-card-|useLocalFlag/, name);
		}
	});
	it("the shell, Me and the end of a session share one switch, so a change is known at once", () => {
		for (const [name, src] of [["shell", shell], ["me", me], ["session", session]] as const) assert.match(src, /useLaptopNotify\(/, name);
	});
	it("the shell notifies by the one rule, once, and asks whether a phone is paired when it has a nudge to announce", () => {
		assert.match(shell, /laptopNotifies\(/);
		assert.match(shell, /announceOnce\(notified\.current, /);
		assert.doesNotMatch(shell, /Notification\.permission === "granted"/);
		// Pairing happens on Me while the shell stays up: what it read when it was first drawn would be stale.
		assert.match(shell, /await pairedNow\(\)/);
	});
	it("switching on asks afresh whether a phone is paired, wherever it is pressed", () => {
		const hook = read("components/lockedin/notify.ts");
		assert.match(hook, /lockedIn\.today\(\)/);
		assert.doesNotMatch(session, /turnOn\(\{/, "the end of a session does not pass its own, older answer");
	});
	it("a switch-on is logged once: by the server when it is saved, by the page only when it was refused", () => {
		const hook = read("components/lockedin/notify.ts");
		assert.match(hook, /granted: false/);
		assert.doesNotMatch(hook, /granted: asked === "granted"/);
	});
	it("the root reads the switch and the cards again after a reset or \"Delete all my data\"", () => {
		const root = read("components/lockedin/root.tsx");
		assert.match(root, /addEventListener\("li:refresh", refreshProfile\)/);
		assert.match(root, /addEventListener\("li:clock", refreshProfile\)/);
		assert.match(me, /deleteAll\(\);\s*window\.dispatchEvent\(new Event\("li:refresh"\)\)/);
	});
	it("a card is dismissed outside React's state updater, so it is saved once", () => {
		const root = read("components/lockedin/root.tsx");
		const fn = /const dismissCard = useCallback\(([\s\S]*?)\}, \[\]\);/.exec(root)?.[1] ?? "";
		assert.ok(fn.length > 0);
		assert.doesNotMatch(fn, /setDismissed\(\(/, "no side effect inside an updater function");
	});
	it("the break-is-over notification follows the switch too", () => {
		assert.doesNotMatch(session, /Notification\.permission === "granted"\) new Notification/);
	});
	it("Me no longer tells a desktop user to look in browser settings", () => {
		assert.doesNotMatch(me, /blocked for this site in your browser settings/);
		assert.doesNotMatch(session, /blocked for this site in your browser settings/);
	});
	it("Today's cards are dismissed in the profile", () => {
		assert.match(today, /dismissCard\(/);
	});
});
