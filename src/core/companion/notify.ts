/**
 * Notifications on the laptop (v4.2, V-125). Pure rules: when the laptop
 * shows a real notification, and what the screen says about it.
 *
 * The desktop app is told "granted" by its own shell and cannot read the
 * operating system's answer to "allow notifications?". So it never claims
 * to know: switching on sends one notification, and a line says where to
 * turn LockedIn on if nothing appeared. A browser does say when it
 * refuses, and that is passed on in the browser's own terms.
 */
import { NOTIFY_COPY, STARTER_CARDS, type StarterCard } from "./policy.ts";

/** Where the page is running: the desktop app on one of three systems, or a browser tab. */
export type NotifyPlace = "mac" | "windows" | "linux" | "browser";

/** What the page is told about its permission. "unsupported": there is no Notification here at all. */
export type NotifyPermission = "granted" | "denied" | "default" | "unsupported";

/** `shellPlatform` is the desktop shell's `process.platform`; null or undefined in a browser. */
export function notifyPlace(shellPlatform: string | null | undefined): NotifyPlace {
	if (!shellPlatform) return "browser";
	if (shellPlatform === "darwin") return "mac";
	if (shellPlatform === "win32") return "windows";
	return "linux";
}

/**
 * The laptop shows a real notification only when the student switched it
 * on, the page may, and no phone is paired: with one, the phone has the
 * notification and the laptop shows the card only (§5.2 item 5, V-44).
 */
export function laptopNotifies(input: { pref: boolean | undefined; permission: NotifyPermission; phonePaired: boolean }): boolean {
	return input.pref === true && input.permission === "granted" && !input.phonePaired;
}

/** The line under the switch while it is on: where to look if nothing appeared. Null in a browser and while off. */
export function notifyHelp(place: NotifyPlace, on: boolean): string | null {
	if (!on || place === "browser") return null;
	return NOTIFY_COPY.help[place];
}

/** What to say when switching on did not work. Null when it did. */
export function notifyRefusal(place: NotifyPlace, permission: NotifyPermission): string | null {
	if (permission === "granted") return null;
	if (permission === "unsupported") return NOTIFY_COPY.unsupported;
	return NOTIFY_COPY.refused[place];
}

/** The dismissed cards a request may save: known names, once each, in the list's order. Null when it is not that. */
export function cleanDismissedCards(raw: unknown): StarterCard[] | null {
	if (!Array.isArray(raw)) return null;
	if (!raw.every((c): c is StarterCard => typeof c === "string" && (STARTER_CARDS as readonly string[]).includes(c))) return null;
	return STARTER_CARDS.filter((c) => raw.includes(c));
}

/**
 * A nudge is announced at most once, and only if the laptop could announce
 * it when it was first seen. One that was already on the screen while the
 * switch was off is not announced when the switch is turned on: the student
 * is looking at it. `seen` is the shell's own record, and is added to.
 */
export function announceOnce(seen: Set<string>, nudgeId: string, notifies: boolean): boolean {
	if (seen.has(nudgeId)) return false;
	seen.add(nudgeId);
	return notifies;
}
