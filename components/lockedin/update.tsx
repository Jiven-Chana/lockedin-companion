"use client";

/**
 * Updates, in the app students download (v4.0, plan 8.2). A line on Today
 * when a new version is ready (one click restarts into it) or is out and
 * cannot install itself; and in Me, the version, what the updater is doing,
 * and "Check now". The desktop shell does the work and reports through
 * `window.lh`; in a browser there is no shell and nothing is shown.
 */

import { useEffect, useState } from "react";
import { UPDATE_COPY, UPDATE_RULES, hasUpdater, newerUpdateState, updateNotice, updateStatusLine, type UpdateState } from "@/src/core";

/** The version this build is, written in when it was built. */
const VERSION = process.env.LH_VERSION ?? "";

/** What the shell's updater last reported. Listens first and asks second, so a reply that arrives late never hides a newer event. */
export function useUpdate(): UpdateState | null {
	const [state, setState] = useState<UpdateState | null>(null);
	useEffect(() => {
		const shell = window.lh;
		if (!shell?.getUpdateState) return;
		let live = true;
		const accept = (next: unknown) => { if (live) setState((now) => newerUpdateState(now, next as UpdateState)); };
		const off = shell.onUpdateStatus?.(accept);
		void shell.getUpdateState().then(accept).catch(() => undefined);
		return () => { live = false; off?.(); };
	}, []);
	return state;
}

function act(kind: "ready" | "blocked") {
	if (kind === "ready") window.lh?.installUpdate?.();
	// The shell sends an address outside the app to the browser.
	else window.open(UPDATE_RULES.downloadPage, "_blank", "noopener");
}

/** The line on Today. Nothing unless an update needs the student. */
export function UpdateNotice() {
	const notice = updateNotice(useUpdate());
	if (!notice) return null;
	return (
		<div className="li-note li-row" role="status" style={{ gap: 12 }}>
			<span style={{ flexGrow: 1 }}>{notice.text}</span>
			<button type="button" className="li-btn" onClick={() => act(notice.kind)}>{notice.action}</button>
		</div>
	);
}

/** Me → Updates. Only in the desktop app. */
export function UpdatesSection() {
	const state = useUpdate();
	const [asked, setAsked] = useState(false);
	useEffect(() => setAsked(false), [state?.revision]);
	if (!hasUpdater(state)) return null;
	const notice = updateNotice(state);
	const busy = state?.status === "checking" || state?.status === "downloading";
	const check = () => {
		setAsked(true);
		void window.lh?.checkForUpdates?.().catch(() => setAsked(false));
	};
	return (
		<section id="updates" className="li-card li-stack" aria-labelledby="up-h" style={{ gap: 10 }}>
			<div className="li-row" style={{ gap: 12 }}>
				<span style={{ flexGrow: 1, display: "flex", flexDirection: "column", gap: 2 }}>
					<h2 id="up-h" className="li-h2">{UPDATE_COPY.title}</h2>
					<span><b>{UPDATE_COPY.version(VERSION)}</b></span>
					<span className="li-small li-muted" aria-live="polite">{updateStatusLine(state) ?? (asked ? UPDATE_COPY.checking : UPDATE_COPY.auto)}</span>
					{notice?.kind === "ready" ? <span className="li-small li-muted">{UPDATE_COPY.readyHint}</span> : null}
				</span>
				{notice ? <button type="button" className="li-btn primary" onClick={() => act(notice.kind)}>{notice.action}</button> : <button type="button" className="li-btn" disabled={busy || asked} onClick={check}>{UPDATE_COPY.check}</button>}
			</div>
		</section>
	);
}
