/**
 * Updates in the app students download (v4.0, plan 8.2; V-111). Pure: what
 * the desktop shell reports about its updater, turned into what LockedIn's
 * screens say. The shell does the work (electron/main.cjs; on a Mac,
 * electron/mac-updater.cjs); a browser has no shell and shows none of this.
 */

import { UPDATE_COPY } from "./policy.ts";

/**
 * What the shell reports. `downloaded`: the new version is on this computer
 * and checked, waiting for a restart. `blocked` (macOS only): a newer version
 * is out, but this copy sits where it cannot be replaced.
 */
export type UpdateStatus = "idle" | "checking" | "downloading" | "up-to-date" | "downloaded" | "blocked" | "error" | "disabled";
export interface UpdateState { status: UpdateStatus; version: string | null; revision: number }

/** The one thing an update asks of the student: restart to take it, or go and download it. Nothing otherwise. */
export interface UpdateNotice { kind: "ready" | "blocked"; text: string; action: string }

/** The line on Today: only when an update is ready to install, or is out and cannot install itself. */
export function updateNotice(state: UpdateState | null): UpdateNotice | null {
	if (state?.status === "downloaded") return { kind: "ready", text: UPDATE_COPY.ready(state.version), action: UPDATE_COPY.restart };
	if (state?.status === "blocked") return { kind: "blocked", text: UPDATE_COPY.blocked(state.version), action: UPDATE_COPY.download };
	return null;
}

/** The state as Me says it, under the version. Null when there is nothing to say yet. */
export function updateStatusLine(state: UpdateState | null): string | null {
	switch (state?.status) {
		case "checking": return UPDATE_COPY.checking;
		case "downloading": return UPDATE_COPY.downloading(state.version);
		case "up-to-date": return UPDATE_COPY.upToDate;
		case "downloaded": return UPDATE_COPY.ready(state.version);
		case "blocked": return UPDATE_COPY.blocked(state.version);
		case "error": return UPDATE_COPY.error;
		default: return null;
	}
}

/** Whether this is the desktop app with an updater at all: a browser, or a developer's run, shows no Updates part. */
export function hasUpdater(state: UpdateState | null): boolean {
	return state !== null && state.status !== "disabled";
}

/** A newer report replaces an older one; a reply that arrives late never hides a later event. */
export function newerUpdateState(current: UpdateState | null, next: UpdateState): UpdateState {
	return current && next.revision < current.revision ? current : next;
}
