"use client";

/**
 * Library (v0.1 V-18): each module's course units grouped by teaching
 * week, the module's current week ("this is week N", reading weeks), and
 * "Add course material" for any shape of material (F-104).
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { LEARN_COPY, NOTE_COPY, PACK_COPY, PRACTISE_COPY, SHARE_COPY, WEEK_COPY, WEEK_SHARES, coversWeek, needsWeeks, unitNotes, unitWeeks, weekLabel, type WeekShare } from "@/src/core";
import { AddModule } from "../add-module";
import { ApiError, lockedIn, type CourseModule, type LectureWithStatus } from "../api";
import { fmtDay, useData } from "../hooks";
import { Icon, ModuleMark, StatusTag } from "../icons";
import { MaterialUpload } from "../material-upload";
import { MicButton, useMic } from "../mic";
import { ModuleNotes } from "../module-notes";
import { Tint, useLockedIn } from "../root";
import { PageHead } from "../shell";
import { WeeksChip, WeeksSheet } from "../weeks-sheet";

function WeekControl({ mod, onChange }: { mod: CourseModule; onChange: () => void }) {
	const [open, setOpen] = useState(false);
	const [week, setWeek] = useState<number>(mod.week ?? 1);
	const [reading, setReading] = useState((mod.readingWeeks ?? []).join(", "));
	const [inReading, setInReading] = useState(mod.reading);
	const [error, setError] = useState<string | null>(null);

	async function save() {
		setError(null);
		const readingWeeks = reading.split(/[\s,]+/).filter(Boolean).map(Number);
		if (readingWeeks.some((w) => !Number.isInteger(w) || w < 1 || w > 52)) return setError("Reading weeks are week numbers, e.g. 6");
		try {
			await lockedIn.setModuleWeek(mod.code, { week, readingWeeks, inReadingWeek: inReading });
			setOpen(false);
			onChange();
		} catch (e) {
			setError(e instanceof ApiError ? e.message : "Couldn't save that");
		}
	}

	const label = mod.week === null ? "Set this week" : mod.reading ? `Reading week (after week ${mod.week})` : `Week ${mod.week}`;
	if (!open) return <button type="button" className="li-chip" onClick={() => setOpen(true)} aria-label={`${mod.name}: ${label}. Change`}>{label}</button>;
	return (
		<div className="li-card flat li-row" style={{ gap: 10, padding: 12 }}>
			{/* As many weeks as the module's sheet shows (v4.0), and the week it is already in if that is later. */}
			<label className="li-row" style={{ gap: 6 }}>This is week <select className="li-input" style={{ width: "auto" }} value={week} onChange={(e) => setWeek(Number(e.target.value))}>{Array.from({ length: Math.max(mod.weekCount, mod.week ?? 0) }, (_, i) => i + 1).map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
			<label className="li-row" style={{ gap: 6 }}><input type="checkbox" checked={inReading} onChange={(e) => setInReading(e.target.checked)} /> and it&apos;s a reading week</label>
			<label className="li-row" style={{ gap: 6 }}>Reading weeks after week <input className="li-input" style={{ width: 90 }} value={reading} onChange={(e) => setReading(e.target.value)} placeholder="e.g. 6" /></label>
			<button type="button" className="li-btn primary" onClick={save}>Save</button>
			<button type="button" className="li-btn" onClick={() => setOpen(false)}>Cancel</button>
			{error ? <span className="li-small" role="alert">{error}</span> : null}
		</div>
	);
}

/** A module's share of the week (V-63): one tap, never hours. The week's blocks follow it the next time they are suggested. */
function ShareControl({ mod, onChange, onError }: { mod: CourseModule; onChange: () => void; onError: (m: string) => void }) {
	const current: WeekShare = mod.share ?? "normal";
	const set = async (share: WeekShare) => {
		if (share === current) return;
		try {
			await lockedIn.setModuleShare(mod.code, share);
			onChange();
		} catch (e) {
			onError(e instanceof ApiError ? e.message : "Couldn't save that");
		}
	};
	return (
		<span className="li-weekshare li-small">
			<span className="li-muted" id={`share-${mod.code}`}>{SHARE_COPY.label}</span>
			<span className="li-seg" role="group" aria-labelledby={`share-${mod.code}`}>
				{WEEK_SHARES.map((s) => <button key={s} type="button" aria-pressed={current === s} onClick={() => void set(s)}>{SHARE_COPY[s]}</button>)}
			</span>
		</span>
	);
}

export function LibraryScreen() {
	const router = useRouter();
	const practise = async (code: string) => {
		try {
			const { sessionId } = await lockedIn.startPractise(code);
			router.push(`/app/session/${sessionId}`);
		} catch (e) {
			setMsg(e instanceof ApiError ? e.message : "Couldn't start that");
		}
	};
	const { now } = useLockedIn();
	const [q, setQ] = useState("");
	const mic = useMic(useCallback((t: string) => setQ((x) => (x ? `${x.trimEnd()} ${t}` : t).replace(/[.?!]+$/, "")), []), "search");
	const [adding, setAdding] = useState<string | null>(null);
	const [knowing, setKnowing] = useState<string | null>(null);
	// The module whose weeks sheet is open (v4.0): from its header, from a unit's weeks, or by itself after an upload.
	const [weeksOf, setWeeksOf] = useState<string | null>(null);
	// "Rewrite questions" (v3.1) asks first: it uses the student's AI, so it never happens by itself.
	const [rewriting, setRewriting] = useState<string | null>(null);
	async function rewrite(code: string) {
		setRewriting(null);
		try {
			const r = await lockedIn.rewriteQuestions(code);
			setMsg(PACK_COPY.rewrite.started(r.units));
		} catch (e) {
			setMsg(e instanceof ApiError ? e.message : "Couldn't start that");
		}
	}
	const [msg, setMsg] = useState<string | null>(null);
	const course = useData(() => lockedIn.course());
	const search = useData(() => (q.trim() ? lockedIn.lectures(q.trim()) : Promise.resolve(null)), [q]);

	// "Learn this" starts at once: the topic is already known (step 5).
	async function learn(lectureId: string) {
		try {
			const { sessionId } = await lockedIn.startLearn({ lectureId });
			router.push(`/app/session/${sessionId}`);
		} catch (e) {
			setMsg(e instanceof ApiError ? e.message : "Couldn't start that");
		}
	}

	// "Learn" on a module (v3.1): the session opens on "What do you want from this session?", with the whole module in reach.
	async function learnModule(code: string) {
		try {
			const { sessionId } = await lockedIn.startLearn({ module: code });
			router.push(`/app/session/${sessionId}`);
		} catch (e) {
			setMsg(e instanceof ApiError ? e.message : "Couldn't start that");
		}
	}

	const hits = search.data ? new Set(search.data.map((l) => l.id)) : null;
	const modules = course.data ?? [];

	// A unit is one row: its weeks, said once (v3.0.1), its title, and a line under the title only when there is something to say.
	const unitRow = (l: LectureWithStatus, thisWeek: boolean) => {
		const notes = [l.start ? fmtDay(l.start, now) : null, ...unitNotes(l, thisWeek)].filter(Boolean);
		return (
		<div key={l.id} className="li-tl">
			{/* A unit made from material says its weeks on a button that opens its module's sheet (v4.0). A timetabled lecture's week comes from the calendar. */}
			<span className="li-tl-time">{l.start ? weekLabel(l.week) : <WeeksChip title={l.title} weeks={unitWeeks(l)} onOpen={() => setWeeksOf(l.module)} />}</span>
			<span style={{ flexGrow: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
				<Link href={`/app/library/${l.id}`}><b>{l.title}</b></Link>
				{notes.length ? <span className="li-small li-muted">{notes.join(" · ")}</span> : null}
			</span>
			{l.status === "revisit" ? <StatusTag status="revisit" /> : l.status === "answered" ? <StatusTag status="answered" /> : <StatusTag status="notyet" />}
			<Link className="li-btn soft" href={`/app/library/${l.id}`}>Open</Link>
			<button type="button" className="li-btn" disabled={!l.hasMaterials} onClick={() => void learn(l.id)}><Icon.learn />{LEARN_COPY.button}</button>
		</div>
		);
	};

	return (
		<>
			<PageHead eyebrow="Library" title="Your course">
				<div className="li-row" style={{ marginTop: 12, gap: 8 }}>
					<label className="li-row" style={{ flex: "1 1 320px", maxWidth: 520, gap: 0, position: "relative" }}>
						<span className="li-sr">Search units and slides</span>
						<span style={{ position: "absolute", left: 14, color: "var(--li-muted)" }}><Icon.search /></span>
						<input className="li-input" style={{ paddingLeft: 44 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your course and slides, e.g. ethnography" />
					</label>
					<MicButton mic={mic} />
				</div>
				{/* A module the timetable doesn't know about (V-64): a name is enough. */}
				<div style={{ marginTop: 12 }}><AddModule onAdd={() => void course.reload()} /></div>
			</PageHead>
			{msg ? <div className="li-note" role="status">{msg}</div> : null}
			{course.error ? <div className="li-card">Couldn&apos;t load your course: {course.error.message}</div> : null}
			{modules.map((m) => {
				const shown = hits ? m.units.filter((l) => hits.has(l.id)) : m.units;
				if (hits && shown.length === 0) return null;
				return (
					<Tint key={m.code} module={m.code}>
						<section className="li-stack" aria-labelledby={`m-${m.code}`}>
							<div className="li-row">
								<ModuleMark module={m.code} />
								<h2 id={`m-${m.code}`} className="li-h2" style={{ flexGrow: 1 }}>{m.name}</h2>
								<WeekControl key={`${m.code}-${m.week}-${m.reading}`} mod={m} onChange={() => void course.reload()} />
								<span className="li-small li-muted">{m.units.filter((l) => l.status !== "not-started").length} of {m.units.length} started</span>
								{/* A quick round across the whole module (V-40): only once a unit has material to draw questions from. */}
								{/* The two ways to study a module (V-40): the tutor, or a quick round. Each needs a unit with material. */}
								{!hits && m.units.some((l) => l.hasMaterials) ? <button type="button" className="li-btn" onClick={() => void learnModule(m.code)}>{LEARN_COPY.moduleButton}</button> : null}
								{!hits && m.units.some((l) => l.hasMaterials) ? <button type="button" className="li-btn" onClick={() => void practise(m.code)}>{PRACTISE_COPY.button}</button> : null}
							</div>
							{/* What the app holds about you here (V-53): one quiet link, closed until asked for. */}
							{!hits ? (
								<div className="li-row" style={{ gap: 12 }}>
									{/* Beside the module's other quiet actions (v3.0.1), so a long module name never pushes it onto a row of its own. */}
									<button type="button" className="li-btn ghost" onClick={() => setAdding(adding === m.code ? null : m.code)}><Icon.plus />Add course material</button>
									{/* One sheet for the whole module's weeks (v4.0): only when it has a unit made from material to put on it. */}
									{m.units.some((l) => !l.start) ? <button type="button" className="li-btn ghost li-small" onClick={() => setWeeksOf(m.code)}>{WEEK_COPY.setWeeks}</button> : null}
									{m.units.some((l) => l.hasMaterials) ? <button type="button" className="li-btn ghost li-small" aria-expanded={knowing === m.code} onClick={() => setKnowing(knowing === m.code ? null : m.code)}>{NOTE_COPY.link} ›</button> : null}
									{m.units.some((l) => l.hasMaterials) ? <button type="button" className="li-btn ghost li-small" aria-expanded={rewriting === m.code} onClick={() => setRewriting(rewriting === m.code ? null : m.code)}>{PACK_COPY.rewrite.button}</button> : null}
									<span style={{ flexGrow: 1 }} />
									<ShareControl mod={m} onChange={() => void course.reload()} onError={setMsg} />
								</div>
							) : null}
							{rewriting === m.code ? (
								<div className="li-note li-row" role="group" aria-label={PACK_COPY.rewrite.button} style={{ gap: 10 }}>
									<span style={{ flexGrow: 1 }}>{PACK_COPY.rewrite.confirm(m.units.filter((l) => l.hasMaterials).length)}</span>
									<button type="button" className="li-btn" onClick={() => void rewrite(m.code)}>{PACK_COPY.rewrite.yes}</button>
									<button type="button" className="li-btn ghost" onClick={() => setRewriting(null)}>{PACK_COPY.rewrite.no}</button>
								</div>
							) : null}
							{knowing === m.code ? <ModuleNotes code={m.code} onClose={() => setKnowing(null)} /> : null}
							{adding === m.code ? (
								<MaterialUpload code={m.code} name={m.name} weekCount={m.weekCount} onClose={() => setAdding(null)} onSaved={(units) => { const n = units.length; setAdding(null); setMsg(`${n} ${n === 1 ? "unit" : "units"} added to ${m.name}.`); void course.reload(); if (needsWeeks(units)) setWeeksOf(m.code); }} />
							) : null}
							{shown.length === 0 && adding !== m.code ? (
								<div className="li-card li-empty">Nothing here yet. Add your slides, notes or a whole semester&apos;s material, and I&apos;ll split it into units.</div>
							) : null}
							{shown.length ? (
								<div className="li-card" style={{ padding: "8px 24px" }}>
									{/* Already in course order: by first week, units with no week last. "This week" is any unit ticked for the module's week. */}
									{shown.map((u) => unitRow(u, m.week !== null && coversWeek(u, m.week)))}
								</div>
							) : null}
						</section>
					</Tint>
				);
			})}
			{weeksOf ? <WeeksSheet key={weeksOf} code={weeksOf} name={modules.find((m) => m.code === weeksOf)?.name} onClose={() => setWeeksOf(null)} onSaved={() => { setWeeksOf(null); void course.reload(); }} /> : null}
		</>
	);
}
