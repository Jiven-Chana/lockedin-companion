"use client";

/**
 * "On this laptop" (v4.2, V-125): the one switch the shell, Me and the end
 * of a session share. The choice is in the profile (through the root); what
 * the page may do is asked of the browser or the desktop shell.
 */

import { useCallback, useEffect, useState } from "react";
import { NOTIFY_COPY, notifyHelp, notifyPlace, notifyRefusal, type NotifyPermission } from "@/src/core";
import { lockedIn } from "./api";
import { useLockedIn } from "./root";

/** What the page is told right now. */
export function notifyPermissionNow(): NotifyPermission {
	return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

export function useLaptopNotify() {
	const { laptopNotify, setLaptopNotify, shellPlatform } = useLockedIn();
	const place = notifyPlace(shellPlatform);
	// Read after the page is in the browser, so what the server drew and what the browser draws first agree.
	const [permission, setPermission] = useState<NotifyPermission>("default");
	useEffect(() => { setPermission(notifyPermissionNow()); }, [laptopNotify]);
	const on = laptopNotify && permission === "granted";

	/** Switch on. Resolves to what to tell the student when it did not work, or null when it did. */
	const turnOn = useCallback(async (opts: { phonePaired?: boolean } = {}): Promise<string | null> => {
		if (typeof Notification === "undefined") return notifyRefusal(place, "unsupported");
		let asked: NotifyPermission;
		try {
			asked = await Notification.requestPermission();
		} catch {
			asked = "denied";
		}
		setPermission(asked);
		void lockedIn.event("settings_changed", { changed: ["notifications"], granted: asked === "granted" });
		if (asked !== "granted") return notifyRefusal(place, asked);
		await setLaptopNotify(true);
		// One at once: the system asks its own "allow?" question now, and the student sees that it works.
		try {
			new Notification(NOTIFY_COPY.confirm.title, { body: opts.phonePaired ? NOTIFY_COPY.confirm.bodyPhone : NOTIFY_COPY.confirm.body, tag: "li-notify-on" });
		} catch {
			/* a browser that only notifies from a service worker: the switch is still on */
		}
		return null;
	}, [place, setLaptopNotify]);
	const turnOff = useCallback(() => setLaptopNotify(false), [setLaptopNotify]);

	return { pref: laptopNotify, permission, on, place, help: notifyHelp(place, on), turnOn, turnOff };
}
