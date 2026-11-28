"use client";

/**
 * A module's weeks, set on one sheet (v4.0, V-107): a row for each unit made
 * from the student's material, a column for each teaching week, a tick box
 * in each cell, one Save. Several weeks for one unit and several units in
 * one week are both just ticks. It replaces the control each unit had (V-25,
 * v3.1.1), which listed 20 weeks and set one unit at a time.
 *
 * The sheet opens from a module in the Library, from a unit's weeks, and by
 * itself after an upload that leaves a unit with no week. Cancel or Escape
 * closes it without saving. A click outside does not: a stray click would
 * throw away a module's worth of ticks.
 */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { WEEK_COPY, WEEK_RULES, weeksLabel } from "@/src/core";
import { ApiError, lockedIn, type ModuleWeeks } from "./api";
import { Icon } from "./icons";
import { Tint } from "./root";

/** A unit's weeks as words on a button that opens its module's sheet: "Weeks 2, 3", or "Week not set". */
export function WeeksChip({ title, weeks, onOpen }: { title: string; weeks: readonly number[]; onOpen: () => void }) {
	const label = weeksLabel(weeks);
	return <button type="button" className="li-chip li-week-chip" onClick={onOpen} aria-label={WEEK_COPY.open(title, label)} title={WEEK_COPY.setWeeks}>{label}</button>;
}

/** `name`: the module's name when the caller has it, so the heading is right before the sheet has loaded. */
type SheetProps = { code: string; name?: string; onClose: () => void; onSaved: () => void };

/**
 * The sheet is drawn at the app's root, not where it was asked for: a page
 * moves what arrives on it (the short rise), and anything that moves takes a
 * fixed layer with it, so for that moment the sheet sat far down the page.
 */
export function WeeksSheet(props: SheetProps) {
	const [host, setHost] = useState<Element | null>(null);
	useEffect(() => setHost(document.querySelector(".li-root") ?? document.body), []);
	return host ? createPortal(<Sheet {...props} />, host) : null;
}

function Sheet({ code, name, onClose, onSaved }: SheetProps) {
	const [sheet, setSheet] = useState<ModuleWeeks | null>(null);
	const [ticks, setTicks] = useState<Record<string, number[]>>({});
	const [extra, setExtra] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const box = useRef<HTMLDivElement>(null);
	// Read when a key is pressed, so a parent that re-draws does not re-run the effect and steal the focus.
	const close = useRef(onClose);
	close.current = onClose;

	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		box.current?.focus();
		const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("keydown", onKey);
			opener?.focus?.();
		};
	}, []);

	useEffect(() => {
		let live = true;
		lockedIn.moduleWeeks(code).then((s) => {
			if (!live) return;
			setSheet(s);
			setTicks(Object.fromEntries(s.units.map((u) => [u.id, u.weeks])));
		}).catch((e) => { if (live) setError(e instanceof ApiError ? e.message : WEEK_COPY.failed); });
		return () => { live = false; };
	}, [code]);

	const columns = sheet ? Math.min(WEEK_RULES.maxWeek, sheet.columns + extra) : 0;
	const weeks = Array.from({ length: columns }, (_, i) => i + 1);
	const toggle = (id: string, week: number) => setTicks((all) => {
		const row = all[id] ?? [];
		return { ...all, [id]: row.includes(week) ? row.filter((w) => w !== week) : [...row, week].sort((a, b) => a - b) };
	});

	// The arrow keys walk the boxes, as in any grid: Tab alone would be one stop per box.
	function onArrow(e: React.KeyboardEvent<HTMLTableSectionElement>) {
		const step: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
		const by = step[e.key];
		const at = (e.target as HTMLElement).dataset;
		if (!by || at.r === undefined || at.c === undefined) return;
		const next = e.currentTarget.querySelector<HTMLInputElement>(`input[data-r="${Number(at.r) + by[0]}"][data-c="${Number(at.c) + by[1]}"]`);
		if (!next) return;
		e.preventDefault();
		next.focus();
	}

	async function save() {
		if (!sheet) return;
		setBusy(true);
		setError(null);
		try {
			await lockedIn.setModuleWeeks(code, sheet.units.map((u) => ({ id: u.id, weeks: ticks[u.id] ?? [] })));
			onSaved();
		} catch (e) {
			setError(e instanceof ApiError ? e.message : WEEK_COPY.failed);
			setBusy(false);
		}
	}

	const title = WEEK_COPY.sheetTitle(sheet?.name ?? name ?? code);
	return (
		<Tint module={code}>
			<div className="li-sheet-back">
				<div ref={box} className="li-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
					<div className="li-row li-sheet-head">
						<h2 className="li-h2" style={{ flexGrow: 1 }}>{title}</h2>
						<button type="button" className="li-btn ghost" onClick={onClose} disabled={busy}>{WEEK_COPY.cancel}</button>
						<button type="button" className="li-btn primary" onClick={() => void save()} disabled={busy || !sheet || sheet.units.length === 0}>{WEEK_COPY.save}</button>
					</div>
					<p className="li-small li-muted li-sheet-hint">{WEEK_COPY.hint}{sheet?.thisWeek ? ` ${WEEK_COPY.thisWeek(sheet.thisWeek)}` : ""}</p>
					{error ? <div className="li-note" role="alert" style={{ margin: "0 24px" }}>{error}</div> : null}
					{sheet && sheet.units.length === 0 ? <p className="li-sheet-hint">{WEEK_COPY.noUnits}</p> : null}
					{sheet && sheet.units.length > 0 ? (
						<div className="li-sheet-body">
							<table className="li-weeks">
								<thead>
									<tr>
										<th scope="col" className="li-weeks-unit">{WEEK_COPY.unit}</th>
										{weeks.map((w) => (
											<th key={w} scope="col" data-now={sheet.thisWeek === w ? "true" : undefined} aria-label={WEEK_COPY.week(w)}>{w}</th>
										))}
										<th scope="col" className="li-weeks-more">
											{columns < WEEK_RULES.maxWeek ? <button type="button" className="li-btn ghost" onClick={() => setExtra((n) => n + 1)} aria-label={WEEK_COPY.oneMore} title={WEEK_COPY.oneMore}><Icon.plus /></button> : null}
										</th>
									</tr>
								</thead>
								<tbody onKeyDown={onArrow}>
									{sheet.units.map((u, r) => (
										<tr key={u.id}>
											<th scope="row" className="li-weeks-unit">{u.title}</th>
											{weeks.map((w) => (
												<td key={w} data-now={sheet.thisWeek === w ? "true" : undefined}>
													<input type="checkbox" data-r={r} data-c={w} checked={(ticks[u.id] ?? []).includes(w)} onChange={() => toggle(u.id, w)} aria-label={WEEK_COPY.cell(u.title, w)} />
												</td>
											))}
											<td />
										</tr>
									))}
								</tbody>
							</table>
						</div>
					) : null}
					{!sheet && !error ? <p className="li-sheet-hint li-muted" aria-live="polite">…</p> : null}
				</div>
			</div>
		</Tint>
	);
}
