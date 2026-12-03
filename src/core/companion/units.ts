/**
 * Course units and the module calendar (v0.1 V-18, spec §5.5, F-104).
 * Pure: the server converts files to pages and asks the AI for a split;
 * these rules decide when the AI is needed, check what it proposes, and
 * work out which teaching week a module is in.
 */

import { ATTACH_COPY, ATTACH_RULES, LIBRARY_COPY, MATERIALS_COPY, MATERIALS_RULES, SETUP_RULES, WEEK_COPY, WEEK_RULES } from "./policy.ts";
import { addDays, dateKey, startOfWeek } from "./time.ts";
import type { ModuleInfo } from "./types.ts";

/** One page of an uploaded file, as the split sees it. */
export interface UnitPage {
	number: number;
	/** The page's first line or heading ("" when the page has no text). */
	title: string;
	/** How much text the page has (0 = image-only: "no text found"). */
	chars: number;
}

/** A proposed course unit: a run of pages from one file. */
export interface ProposedUnit {
	title: string;
	/** Teaching week, or 0 when the material doesn't say. */
	week: number;
	pages: [number, number];
}

export type ProposalVia = "name" | "ai" | "fallback";

const WEEK_IN_NAME = /(?:^|[^a-z])(?:week|wk|w)[\s_.-]*0?(\d{1,2})(?![\d])/i;
const WEEK_HEADING = /^\s*(?:week|wk)\s*0?(\d{1,2})\b/i;

/** "GT_Week03_nash.pdf" → 3; null when the name carries no week. */
export function weekFromName(name: string): number | null {
	const m = WEEK_IN_NAME.exec(name.replace(/\.[a-z0-9]+$/i, ""));
	if (!m) return null;
	const w = Number(m[1]);
	return w >= 1 && w <= 52 ? w : null;
}

/** A readable unit title from a file name: "GT_Week03_nash-equilibrium.pdf" → "nash equilibrium". */
export function titleFromName(name: string): string {
	const base = name.replace(/\.[a-z0-9]+$/i, "").replace(WEEK_IN_NAME, " ").replace(/[_-]+/g, " ").replace(/\s{2,}/g, " ").trim();
	return base || name;
}

/**
 * Units without an AI call. A file named for one week is one unit. A file
 * whose pages start "Week N" headings splits there. Anything else is one
 * unit with an unknown week, which the AI split can improve on.
 */
export function proposeWithoutAi(file: { name: string; pages: UnitPage[] }): { units: ProposedUnit[]; via: ProposalVia; confident: boolean } {
	const n = Math.max(1, file.pages.length);
	const firstTitle = file.pages.find((p) => p.title)?.title;
	const week = weekFromName(file.name);
	if (week !== null) return { units: [{ title: firstTitle || titleFromName(file.name), week, pages: [1, n] }], via: "name", confident: true };

	const starts = file.pages.map((p) => ({ p, m: WEEK_HEADING.exec(p.title) })).filter((x) => x.m);
	if (starts.length >= 2) {
		const units: ProposedUnit[] = starts.map((x, i) => {
			const from = i === 0 ? 1 : x.p.number;
			const to = i + 1 < starts.length ? starts[i + 1]!.p.number - 1 : n;
			const title = x.p.title.replace(WEEK_HEADING, "").replace(/^[\s:–-]+/, "").trim() || `Week ${x.m![1]}`;
			return { title, week: Number(x.m![1]), pages: [from, to] as [number, number] };
		});
		return { units, via: "name", confident: true };
	}
	return { units: [{ title: firstTitle || titleFromName(file.name), week: 0, pages: [1, n] }], via: "fallback", confident: false };
}

/** Ask the AI to split this file? Only when no rule above was confident and there's enough to split. */
export function wantsAiSplit(file: { name: string; pages: UnitPage[] }, minPages: number): boolean {
	return !proposeWithoutAi(file).confident && file.pages.length >= minPages;
}

/**
 * Check an AI proposal against the file: titles present and short, page
 * ranges inside the file, in order and not overlapping, weeks 0 to 52.
 * Returns a problem for the model to fix, or null.
 */
export function checkProposal(units: readonly ProposedUnit[], pageCount: number): string | null {
	if (units.length === 0) return "propose at least one unit";
	let last = 0;
	for (const [i, u] of units.entries()) {
		if (!u.title?.trim() || u.title.length > 80) return `unit ${i + 1}: the title must be 1 to 80 characters`;
		if (!Number.isInteger(u.week) || u.week < 0 || u.week > 52) return `unit ${i + 1}: week must be 0 (unknown) to 52`;
		const [from, to] = u.pages;
		if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > pageCount || from > to) return `unit ${i + 1}: pages must be within 1 to ${pageCount}, from ≤ to`;
		if (from <= last) return `unit ${i + 1}: pages overlap or are out of order`;
		last = to;
	}
	return null;
}

/** "Week 3", or "Week not set" for a week that is unknown (0): where one week number becomes words (V-25). */
export function weekLabel(week: number | null | undefined): string {
	return typeof week === "number" && week > 0 ? WEEK_COPY.week(week) : WEEK_COPY.notSet;
}

/** What a unit's weeks are read from: the set, or what an older version stored. */
export type UnitWeeks = { week: number; weeks?: readonly number[] | undefined; weekTo?: number | undefined };

/**
 * Every week a unit is taught in (v4.0), sorted. The set when there is one;
 * otherwise the one week, or each week of a range stored by v3.1.1. Empty
 * when the week is not known.
 */
export function unitWeeks(unit: UnitWeeks): number[] {
	if (unit.weeks) return cleanWeeks(unit.weeks) ?? [];
	if (!(unit.week > 0)) return [];
	const to = Math.max(unit.week, unit.weekTo ?? unit.week);
	return Array.from({ length: to - unit.week + 1 }, (_, i) => unit.week + i);
}

/** A row of ticks as a set of weeks: whole numbers 1 to 52, sorted, no repeats. Null for anything else. */
export function cleanWeeks(value: unknown): number[] | null {
	if (!Array.isArray(value)) return null;
	if (!value.every((w) => Number.isInteger(w) && w >= 1 && w <= WEEK_RULES.maxWeek)) return null;
	return [...new Set(value as number[])].sort((a, b) => a - b);
}

/** "Week 3", "Weeks 2, 3" or "Week not set": a unit's weeks in words. */
export function weeksLabel(weeks: readonly number[]): string {
	return weeks.length === 0 ? WEEK_COPY.notSet : weeks.length === 1 ? WEEK_COPY.week(weeks[0]!) : WEEK_COPY.list(weeks);
}

/** Whether a unit is taught in a teaching week: the one question every "this week" asks. */
export function coversWeek(unit: UnitWeeks, week: number): boolean {
	return week > 0 && unitWeeks(unit).includes(week);
}

/** Units made from material that still have no week: the sheet opens by itself for these (v4.0). */
export function needsWeeks(units: readonly (UnitWeeks & { start?: string | undefined })[]): boolean {
	return units.some((u) => !u.start && unitWeeks(u).length === 0);
}

/**
 * How many week columns a module's sheet has (v4.0, V-108): the term's 11,
 * or as far as its timetable or any of its units already goes, plus one for
 * each press of "One more week". Never past week 52.
 */
export function gridWeeks(input: { units: readonly UnitWeeks[]; timetableWeeks: number; extra?: number }): number {
	const furthest = Math.max(0, ...input.units.map((u) => unitWeeks(u).at(-1) ?? 0));
	return Math.min(WEEK_RULES.maxWeek, Math.max(WEEK_RULES.termWeeks, input.timetableWeeks, furthest) + Math.max(0, input.extra ?? 0));
}

const sameName = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * A unit's name, told apart from the others in its module (v4.0, V-109).
 * Slides named from their first page all take the module's title slide
 * ("Neural Computation" six times). A name that repeats one already taken,
 * or only says the module, takes its week ("Neural Computation, week 3");
 * with no week, or when that is taken too, the file's name ("3RC
 * Computation, 5NP"). No AI call, and a name nothing else has is left alone.
 */
export function distinctTitle(title: string, input: { taken: readonly string[]; module?: string; week: number; file: string; max?: number }): string {
	const base = title.replace(/\s+/g, " ").trim();
	const taken = (t: string) => input.taken.some((x) => sameName(x, t)) || (!!input.module && sameName(input.module, t));
	if (!base || !taken(base)) return base;
	const max = input.max ?? SETUP_RULES.unitTitleMax;
	const withTail = (tail: string) => `${base.slice(0, Math.max(1, max - tail.length - 2)).trimEnd()}, ${tail}`;
	const file = input.file.replace(/\.[a-z0-9]+$/i, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim();
	const tries = [input.week > 0 ? withTail(`week ${input.week}`) : null, file ? withTail(file) : null].filter((t): t is string => t !== null);
	return tries.find((t) => !taken(t)) ?? base;
}

/**
 * What the Library says under a unit's title (v3.0.1), beyond its date: that
 * it is this week's, that the student missed it, that it has no material.
 * Most units say nothing, so most rows are one line.
 */
export function unitNotes(unit: { attended?: boolean | null; hasMaterials: boolean }, thisWeek: boolean): string[] {
	return [thisWeek ? LIBRARY_COPY.thisWeek : null, unit.attended === false ? LIBRARY_COPY.notThere : null, unit.hasMaterials ? null : LIBRARY_COPY.noMaterial].filter((x): x is NonNullable<typeof x> => x !== null);
}

/** How much text a run of pages holds. */
export function unitChars(pages: readonly UnitPage[], range: readonly [number, number]): number {
	return pages.filter((p) => p.number >= range[0] && p.number <= range[1]).reduce((n, p) => n + p.chars, 0);
}

/** Too little to study from (V-24): the words "Week 8" pasted on their own, a title page, an image-only scan. */
export function unitTooShort(pages: readonly UnitPage[], range: readonly [number, number], minChars: number): boolean {
	return unitChars(pages, range) < minChars;
}

/**
 * Notes or pasted text (a Canvas weekly summary) as pages: one page per
 * heading ("# …" or "Week N…" lines), or fixed-size pages when it has
 * none, so the same split and citations work as for a PDF.
 */
export function textToPages(text: string, pageChars: number): { number: number; markdown: string }[] {
	const lines = text.replace(/\r\n?/g, "\n").split("\n");
	const out: string[][] = [];
	for (const line of lines) {
		if ((/^#{1,3}\s+\S/.test(line) || WEEK_HEADING.test(line)) && out.length > 0 && out[out.length - 1]!.some((l) => l.trim())) out.push([line]);
		else (out[out.length - 1] ?? (out.push([]), out[0]!)).push(line);
	}
	const chunks = out.length > 1 ? out.map((p) => p.join("\n").trim()) : chunk(text.trim(), pageChars);
	return chunks.filter(Boolean).map((markdown, i) => ({ number: i + 1, markdown }));
}

function chunk(text: string, size: number): string[] {
	const paras = text.split(/\n{2,}/);
	const out: string[] = [];
	let cur = "";
	for (const p of paras) {
		if (cur && cur.length + p.length > size) {
			out.push(cur);
			cur = "";
		}
		cur = cur ? `${cur}\n\n${p}` : p;
	}
	if (cur) out.push(cur);
	return out;
}

// ─── the module calendar ────────────────────────────────────────────────────

/** Reading weeks that fall before teaching week `week` (a reading week after week 6 is before week 7). */
function readingWeeksBefore(module: Pick<ModuleInfo, "readingWeeks">, week: number): number {
	return (module.readingWeeks ?? []).filter((r) => r < week).length;
}

/**
 * "This is week N": the Monday of teaching week 1, counting back over the
 * reading weeks already passed. `inReadingWeek` means this calendar week is
 * the reading week after teaching week N.
 */
export function weekOneStartFor(now: Date, week: number, readingWeeks: readonly number[] = [], inReadingWeek = false): string {
	const passed = readingWeeks.filter((r) => r < week || (inReadingWeek && r === week)).length;
	const back = week - 1 + passed;
	return dateKey(addDays(startOfWeek(now), -7 * back));
}

export interface ModuleWeek {
	/** The current teaching week (the last one taught, during a reading week), or null when unknown. */
	week: number | null;
	/** This calendar week is a reading week. */
	reading: boolean;
}

/** Which teaching week a module is in now (spec §5.5). Reading weeks don't advance the count. */
export function currentWeek(module: Pick<ModuleInfo, "weekOneStart" | "readingWeeks">, now: Date): ModuleWeek {
	if (!module.weekOneStart) return { week: null, reading: false };
	const [y, m, d] = module.weekOneStart.split("-").map(Number);
	const start = new Date(y!, m! - 1, d!);
	const elapsed = Math.floor((startOfWeek(now).getTime() - startOfWeek(start).getTime()) / (7 * 86_400_000));
	if (elapsed < 0) return { week: null, reading: false };
	// Walk calendar weeks, inserting each reading week after its teaching week.
	let teaching = 1;
	let reading = false;
	const readingAfter = new Set(module.readingWeeks ?? []);
	for (let w = 0; w < elapsed; w++) {
		if (reading) {
			reading = false;
			teaching++;
		} else if (readingAfter.has(teaching)) reading = true;
		else teaching++;
	}
	return { week: teaching, reading };
}

export { readingWeeksBefore };

/**
 * What kind of course material a file is (v3.1), from its name and its first
 * bytes: a PDF, text (Markdown or plain), a saved web page, or null for a
 * kind LockedIn does not take (Word, PowerPoint…). A file with no ending is
 * read as text, unless it starts like a web page.
 */
export function materialKind(name: string, head: Uint8Array): "pdf" | "text" | "html" | null {
	if (/\.pdf$/i.test(name) || (head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46)) return "pdf";
	if (/\.(md|markdown|txt)$/i.test(name)) return "text";
	if (/\.html?$/i.test(name)) return "html";
	if (/\.[a-z0-9]{2,5}$/i.test(name)) return null;
	const start = String.fromCharCode(...head.slice(0, 200)).trimStart().toLowerCase();
	return start.startsWith("<!doctype html") || start.startsWith("<html") ? "html" : "text";
}

/**
 * Send several files one at a time (v3.1): each travels by itself, so the
 * total size never matters, and one that fails is named while the rest go on.
 */
export async function eachFile<F extends { name: string; size?: number }, T>(files: readonly F[], send: (file: F, index: number) => Promise<T>): Promise<{ done: T[]; failed: { name: string; error: string }[] }> {
	const done: T[] = [];
	const failed: { name: string; error: string }[] = [];
	for (const [i, f] of files.entries()) {
		// A file over the limit is not sent at all (v4.0): it is named, and the others go on.
		if (typeof f.size === "number" && f.size > MATERIALS_RULES.maxFileBytes) {
			failed.push({ name: f.name, error: MATERIALS_COPY.tooBig(f.name) });
			continue;
		}
		try {
			done.push(await send(f, i));
		} catch (e) {
			failed.push({ name: f.name, error: e instanceof Error && e.message ? e.message : `${f.name} could not be read` });
		}
	}
	return { done, failed };
}

/**
 * What is said under Attach when some of the files chosen were not added (v4.2.1): each reason once, however many
 * files it stopped, and after them how many were left out because the session was full. Null when all went in.
 * (Twelve files chosen used to say "A session takes up to 5 files." seven times.)
 */
export function attachNote(failed: readonly { name: string; error: string }[], leftOut: number): string | null {
	const reasons = [...new Set(failed.map((f) => f.error))];
	// The server's own refusal of a file past the limit is the same sentence: it is counted, not repeated.
	const full = leftOut + failed.filter((f) => f.error === ATTACH_COPY.tooMany).length;
	const other = reasons.filter((r) => r !== ATTACH_COPY.tooMany).map((error) => ({ name: "", error }));
	const faults = other.length ? MATERIALS_COPY.couldNotRead(other) : null;
	const limit = full ? `${ATTACH_COPY.tooMany} ${ATTACH_COPY.leftOut(full)}` : null;
	// Another fault alone reads as it always has; with the limit after it, it ends in a full stop first.
	return faults && limit ? `${faults}. ${limit}` : (faults ?? limit);
}

/**
 * What kind of file was attached to a Learn session (v3.1): a picture the AI
 * can read (PNG, JPEG, WebP), or any kind course material comes in. Null
 * for anything else (a Word file, a HEIC photo).
 */
export function attachmentKind(name: string, head: Uint8Array): "image" | "pdf" | "text" | "html" | null {
	const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
	const jpeg = head[0] === 0xff && head[1] === 0xd8;
	const webp = head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46 && head[8] === 0x57 && head[9] === 0x45;
	if (png || jpeg || webp || /\.(png|jpe?g|webp)$/i.test(name)) return "image";
	return materialKind(name, head);
}

/** The picture's type, from its first bytes or its name. */
export function imageMime(name: string, head: Uint8Array): "image/png" | "image/jpeg" | "image/webp" {
	if (head[0] === 0x89 || /\.png$/i.test(name)) return "image/png";
	if (head[0] === 0x52 || /\.webp$/i.test(name)) return "image/webp";
	return "image/jpeg";
}

/**
 * Attached files as the part of a message the tutor reads (v3.1): each by
 * name, its text, and how many pictures of it travel with the message. The
 * text of all of them shares one budget; a short file keeps all of itself
 * and a long one says where it was cut.
 */
export function attachmentBlock(files: readonly { name: string; text: string; images: number }[]): string {
	if (files.length === 0) return "";
	const budget = ATTACH_RULES.textTokenBudget * 4;
	// Share the room out: files under an even share keep everything, and what they leave goes to the longer ones.
	let room = budget;
	let left = files.length;
	const allowance = new Map<number, number>();
	for (const [i, f] of [...files.entries()].sort((a, b) => a[1].text.length - b[1].text.length)) {
		const share = Math.floor(room / left);
		const take = Math.min(f.text.length, share);
		allowance.set(i, take);
		room -= take;
		left -= 1;
	}
	const parts = files.map((f, i) => {
		const take = allowance.get(i)!;
		const text = f.text.length > take ? `${f.text.slice(0, take).trimEnd()}\n${ATTACH_COPY.cut}` : f.text.trim();
		const pictures = f.images > 0 ? `(${f.images} ${f.images === 1 ? "picture" : "pictures"} of this file ${f.images === 1 ? "is" : "are"} attached to this message.)` : "";
		return [`### ${f.name}`, text, pictures].filter(Boolean).join("\n");
	});
	return [`ATTACHED BY ME (${files.length} ${files.length === 1 ? "file" : "files"})`, ...parts].join("\n\n").replace(/^(ATTACHED BY ME \([^)]*\))\n\n/, "$1\n");
}
