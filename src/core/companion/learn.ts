/**
 * Learn (v2.0 step 5; V-47, V-54): the tutor teaching, loose on top of the
 * probe, learn, predict, check loop. Pure rules: what the tutor is told at
 * the start, how its chat record becomes ONE step on the screen, and how a
 * typed goal finds its topics.
 *
 * The screen shows one step at a time and never a chat log (AE-5, AFF-C,
 * AE2-3). A step is everything since the student's last answer.
 */

import { derivePlanStatusesLh, type PlanTree } from "../contracts.ts";
import { failedOutputCallIds, hasProbeDone, pendingQuestionOf, sendToUserText, type LhMessage } from "../native-messages.ts";
import { QUESTION_TOOLS } from "../pending.ts";
import type { QuestionAnswerData } from "../question-core.ts";
import { sideSegmentId } from "../side-chat.ts";
import { notesForTutor, type TutorNotes } from "./notes.ts";
import { LEARN_COPY, LEARN_RULES, LEARN_SAYS, RESUME_RULES } from "./policy.ts";
import { isGuess, isShowMeAnswer, questionDataFromCall, toSessionQuestion } from "./question-data.ts";
import { lastSlideRef, parseSlideRefs, trimSlides } from "./slides.ts";
import { unitWeeks } from "./units.ts";
import type { CompanionSession, IntentSuggestion, LearnArtifactKind, LearnItem, LearnPlanView, LearnScope, LearnStage, LearnWhere, LeveledStep, Lecture, SessionSpec, SessionView, StudyMode, Verdict, WhereLevel, WrittenMark } from "./types.ts";

/** How many ideas a plan may hold for a sitting of this length: about one per ten minutes. */
export function planSize(minutes: number): number {
	return Math.min(LEARN_RULES.maxIdeas, Math.max(LEARN_RULES.minIdeas, Math.round(minutes / LEARN_RULES.minutesPerIdea)));
}

/** How many opening questions the tutor may ask, sized to what was asked for. */
export function probeSize(scope: LearnScope): number {
	return LEARN_RULES.probe[scope];
}

// ─── what the tutor is told at the start ────────────────────────────────────

export interface LearnUnit {
	lecture: Lecture;
	slidesMarkdown: string;
	/** Where the tutor can read this unit's slides again (an absolute path). */
	slidesFile: string | null;
	/** The unit's concept map (mermaid graph TD), when its study pack has one. */
	conceptMap?: string | null;
}

export interface LearnOpeningInput {
	spec: SessionSpec;
	lecture: Lecture;
	moduleName?: string;
	units: LearnUnit[];
	now: Date;
	/** A study block's first step (V-44): where the tutor starts. */
	firstStep?: { stem: string; slide: number | null };
	/** What LockedIn knows about the student in this module (V-53). */
	notes?: TutorNotes;
	/** The module's other units (v3.1): one line each, so the tutor can go to them when the goal is there. */
	others?: LearnOtherUnit[];
}

export interface LearnOtherUnit {
	lecture: Lecture;
	/** The titles of its ideas, from its concept map. */
	ideas: string[];
	ideasFile: string | null;
	slidesFile: string | null;
}

/** The titles of a concept map's ideas, in the order written, without their slide numbers ("· S4, S5"). */
export function mapIdeaTitles(mermaid: string, max = Infinity): string[] {
	const out: string[] = [];
	for (const m of mermaid.matchAll(/[A-Za-z0-9_-]+\[(?:"([^"]+)"|([^\]"]+))\]/g)) {
		const title = (m[1] ?? m[2] ?? "").replace(/\s*·\s*S\d+(?:\s*,\s*S\d+)*\s*$/, "").trim();
		if (title && !out.includes(title)) out.push(title);
		if (out.length >= max) break;
	}
	return out;
}

const COVERS: Record<LearnScope, (n: number) => string> = {
	lecture: () => "one lecture.",
	section: () => "one section of a lecture.",
	week: (n) => `this week's lectures (${n}).`,
};
const DEFAULT_WANT: Record<LearnScope, string> = {
	lecture: "Teach me this lecture.",
	section: "Teach me this part of the lecture.",
	week: "Teach me this week's lectures.",
};

/** A unit as the tutor reads it: every week it is taught in (v4.0), "(week 3)" or "(weeks 2, 3)". */
const unitLine = (l: Lecture) => {
	const weeks = unitWeeks(l);
	return `${l.title}${weeks.length ? ` (${weeks.length > 1 ? "weeks" : "week"} ${weeks.join(", ")})` : ""}${l.attended === false ? " (I missed it)" : ""}`;
};

/**
 * The first message of a Learn session. The tutor's instructions
 * (companion/seed/prompts) rely on these field names: change both together.
 */
export function buildLearnOpening(input: LearnOpeningInput): { text: string; slidesTrimmed: boolean } {
	const { spec, lecture } = input;
	const learn = spec.learn ?? { scope: "lecture" as const, minutes: LEARN_RULES.defaultMinutes };
	const week = learn.scope === "week" && input.units.length > 1;
	const lines = [
		"LEARN SESSION",
		`Module: ${input.moduleName ? `${lecture.module} (${input.moduleName})` : lecture.module}`,
		`Covers: ${COVERS[learn.scope](input.units.length)}`,
		...(week ? [] : [`Lecture: ${unitLine(lecture)}`]),
		`What I want: ${learn.goal?.replace(/\s+/g, " ").trim() || DEFAULT_WANT[learn.scope]}`,
		`Time: about ${learn.minutes} minutes. I may stop at any point and pick it up later.`,
		// v3.1: the student chose on the first step. A session from before has no choice recorded.
		learn.check === false ? "Opening check: skipped. Ask nothing; start from what I want." : learn.check === true ? `Opening check: yes, at most ${probeSize(learn.scope)} questions.` : `Opening questions: at most ${probeSize(learn.scope)}.`,
		`Plan: at most ${planSize(learn.minutes)} ideas.`,
		...(spec.nodes?.length ? [`Focus: only the ideas ${spec.nodes.join(", ")}.`] : []),
		...(input.firstStep ? [`First step: start on the same point as "${input.firstStep.stem}"${input.firstStep.slide ? ` (Slide ${input.firstStep.slide})` : ""}.`] : []),
	];
	lines.push(...notesForTutor(input.notes ?? {}));
	// The rest of the module, a line a unit (v3.1): enough to know where a topic lives and what to read for it.
	if (input.others?.length) {
		lines.push("", "OTHER UNITS OF THIS MODULE (read one only when what I want is in it)");
		input.others.forEach((o, i) => lines.push([`M${i + 1}: ${unitLine(o.lecture)}`, o.ideas.length ? `ideas: ${o.ideas.join("; ")}` : null, o.ideasFile ? `IDEAS FILE: ${o.ideasFile}` : null, o.slidesFile ? `SLIDES FILE: ${o.slidesFile}` : null].filter(Boolean).join(" · ")));
	}
	let trimmed = false;
	if (week) {
		// A week in one session opens on the maps of its units; the slides are read as the plan reaches each idea.
		input.units.forEach((u, i) => {
			lines.push("", `UNIT ${i + 1}: ${unitLine(u.lecture)}`);
			if (u.conceptMap?.trim()) lines.push(`IDEAS (in your plan, write each slug as u${i + 1}-<slug>)`, "```mermaid", u.conceptMap.trim(), "```");
			if (u.slidesFile) lines.push(`SLIDES FILE: ${u.slidesFile}`);
		});
	} else {
		const u = input.units[0];
		if (u?.conceptMap?.trim()) lines.push("", "IDEAS (plan on these slugs)", "```mermaid", u.conceptMap.trim(), "```");
		if (u?.slidesFile) lines.push("", `SLIDES FILE: ${u.slidesFile}`);
		const slides = trimSlides(u?.slidesMarkdown ?? "", LEARN_RULES.slideTokenBudget);
		trimmed = slides.trimmed;
		lines.push("", 'SLIDES (cite as "(Slide n)")', slides.markdown.trim());
	}
	return { text: `${lines.join("\n")}\n`, slidesTrimmed: trimmed };
}

/**
 * Which unit a plan idea belongs to. In a week session ideas are written
 * `u2-<slug>`; an idea from one of the module's other units (v3.1, `reach`)
 * is written `m2-<slug>`. Anything else belongs to the session's own unit.
 */
export function learnNodeRef(nodeId: string, lectureIds: readonly string[] | undefined, fallbackLectureId?: string, reach?: readonly string[]): { lectureId: string; nodeId: string } {
	const m = /^([um])(\d+)-(.+)$/.exec(nodeId);
	const unit = m ? (m[1] === "u" ? lectureIds : reach)?.[Number(m[2]) - 1] : undefined;
	if (m && unit) return { lectureId: unit, nodeId: m[3]! };
	return { lectureId: lectureIds?.[0] ?? fallbackLectureId ?? "", nodeId };
}

// ─── the chat record as steps ───────────────────────────────────────────────

const OPENING_RE = /^(LEARN|APP) SESSION\b/;
/** Lines LockedIn sends for a button press. They are not something the student typed, so the step doesn't repeat them. */
const OWN_LINES: readonly string[] = (Object.values(LEARN_SAYS) as unknown[]).filter((v): v is string => typeof v === "string");
/** A correction to "Where you are" is a button press too: it shows on its block, not as something typed. */
const CORRECTION_RE = /^Correction: "(.+)" is (solid|shaky|not yet) for me\./;
const ARTIFACT_KINDS: readonly string[] = ["visual", "demo", "research"];
/** Markers that are bookkeeping, not something that happened in the lesson. */
const QUIET_MARKERS: readonly string[] = ["plan-block", "compaction", "side-question", "side-question-told", "graph-context"];

function userText(m: LhMessage): string {
	const c = (m as { content?: unknown }).content;
	if (typeof c === "string") return c;
	return Array.isArray(c) ? c.map((p: { type?: string; text?: string }) => (p?.type === "text" ? (p.text ?? "") : "")).join("") : "";
}

function answerOf(m: LhMessage): QuestionAnswerData | null {
	if (m.role !== "toolResult" || m.isError || !(QUESTION_TOOLS as readonly string[]).includes(m.toolName)) return null;
	const d = m.details as QuestionAnswerData | null | undefined;
	if (!d || typeof d !== "object" || d.dismissed || typeof d.kind !== "string") return null;
	return d;
}

/**
 * The tutor's mark on a written check: what its reply opens with. It is told to write `Verdict: partly` alone on
 * the first line; real tutors also write it these ways (v4.2.1, V-129), and each was read as no mark at all:
 * bold round the label only (`**Verdict:** partly`), "partly right", a full stop (`Verdict: Partly.`), and the
 * feedback carrying on along the line after a dash, a colon, a comma or a full stop (`Verdict: partly — you got…`).
 * It must still open the reply, and the word must still be one of the three: "Verdict: brilliant" is not a mark,
 * and neither is "Verdict: right-angled triangles".
 */
/**
 * The line as the tutor is told to write it. This reads exactly what v3.1's pattern read
 * (/^\s*[`*_]*\s*verdict:\s*(right|partly|not yet)\s*[`*_]*\s*(?:\n|$)/i), written so that no two parts of it
 * can take the same run of spaces: that pattern took seconds on a verdict followed by thousands of spaces (v4.2.1).
 */
const VERDICT_RE = /^\s*(?:[`*_]+\s*)?verdict:\s*(right|partly|not yet)(?:\s*[`*_]+(?:[^\S\n]*\n\s*|\s*$)|[^\S\n]*(?:\n|$))/i;
/** The other ways (v4.2.1). After the word: the end of the line, or one mark of punctuation and then the feedback. A hyphen counts only with a space after it. */
const VERDICT_LOOSE_RE = /^\s*(?:#{1,6}[ \t]*)?(?:[`*_]+\s*)?verdict[\s`*_]*:[\s`*_]*(right|partly(?:[ \t]+right)?|not[ \t]+yet)(?![A-Za-z0-9])[ \t\r`*_]*(?:(?:[—–:;,.!]|-(?=\s))(?:[`*_]+(?=\s|$))?[ \t\r]*\n?|\n|$)/i;

/** Split a reply into its verdict line and the rest. The line is for the record; the student never sees it. */
export function verdictOf(text: string): { verdict: Verdict | null; rest: string } {
	// The line as the tutor is told to write it is read as it always was; only a reply that one misses is read the looser way.
	const m = VERDICT_RE.exec(text) ?? VERDICT_LOOSE_RE.exec(text);
	if (!m) return { verdict: null, rest: text };
	const word = m[1]!.toLowerCase();
	return { verdict: word.startsWith("not") ? "notyet" : word.startsWith("partly") ? "partly" : "right", rest: text.slice(m[0].length).trim() };
}

function answeredItem(id: string, tool: string, d: QuestionAnswerData, type: unknown): LearnItem {
	const guess = isGuess(tool, d.questionType ?? (typeof type === "string" ? type : undefined));
	const correct = new Set(d.correctIndices ?? []);
	const picked = new Set(d.answers.map((a) => a.index));
	const written = d.text ?? d.other;
	const explanation = d.explanation ?? d.committed;
	const shown = isShowMeAnswer(d);
	return {
		type: "answered",
		id,
		stem: d.questionText,
		guess,
		options: (d.options ?? []).map((o) => ({ label: o.label, picked: picked.has(o.index), answer: correct.has(o.index) })),
		...(written ? { written } : {}),
		dontKnow: d.dontKnow,
		...(d.kind === "quiz" && !guess && !shown ? { correct: d.correct === true } : {}),
		// A written check answered "I don't know" is not yet, without waiting for the tutor to say so.
		...(d.kind === "explain" && !guess && d.dontKnow && !shown ? { verdict: "notyet" as const } : {}),
		...(explanation ? { explanation } : {}),
		...(d.thinking && !shown ? { why: d.thinking } : {}),
	};
}

function artifactItem(toolCallId: string, kind: string, result: unknown): LearnItem | null {
	const r = (result ?? {}) as Record<string, unknown>;
	if (kind === "visual" && typeof r.svg === "string") return { type: "visual", id: toolCallId, svg: r.svg, ...(typeof r.notes === "string" && r.notes ? { notes: r.notes } : {}) };
	if (kind === "demo" && typeof r.html === "string") return { type: "demo", id: toolCallId, title: typeof r.title === "string" ? r.title : "", html: r.html };
	if (kind === "research" && typeof r.brief === "string") {
		const sources = Array.isArray(r.sources) ? r.sources.filter((s): s is { title: string; url: string } => !!s && typeof s.title === "string" && typeof s.url === "string").map((s) => ({ title: s.title, url: s.url })) : [];
		return { type: "research", id: toolCallId, brief: r.brief, sources };
	}
	return null;
}

/**
 * A picture, demo or look-up the engine has finished making but has not put
 * in the chat yet. The engine holds one back while a question is open and
 * hands it over with the answer; the screen shows it as soon as it exists.
 */
export interface LearnMade {
	/** The tutor's call that asked for it. */
	toolCallId: string;
	kind: string;
	result?: unknown;
	/** It could not be made. */
	failed?: boolean;
}

/**
 * Every step of the session, oldest first. A new step starts at each answer
 * and opens with what was answered. Something still being made stays in view
 * in the newest step; once made, it sits where it landed. Something made but
 * still held back by the engine (`made`) shows where the tutor asked for it.
 */
export function learnSteps(messages: readonly LhMessage[], made: readonly LearnMade[] = []): LearnItem[][] {
	const failed = failedOutputCallIds(messages);
	const ready = new Map(made.map((m) => [m.toolCallId, m]));
	const callTypes = new Map<string, unknown>();
	const settled = new Set<string>();
	const planOk = new Set<string>();
	for (const m of messages) {
		if (m.role === "assistant") {
			for (const b of m.content) if (b.type === "toolCall") callTypes.set(b.id, (b.arguments as { type?: unknown } | undefined)?.type);
		} else if (m.role === "toolResult" && m.toolName === "plan_init" && !m.isError && (m.details as { ok?: unknown } | null)?.ok !== false) {
			planOk.add(m.toolCallId);
		} else if (m.role === "custom" && (m.customType === "subagent-steer" || m.customType === "subagent-abort")) {
			const id = (m.details as { toolCallId?: unknown } | null)?.toolCallId;
			if (typeof id === "string") settled.add(id);
		}
	}

	const steps: LearnItem[][] = [[]];
	let step = steps[0]!;
	let planShown = false;
	/** Answers given in the student's own words to a question with a committed answer. */
	const written = new Set<string>();
	for (const m of messages) {
		if (m.role === "user") {
			const t = userText(m).trim();
			if (t && !OPENING_RE.test(t) && !OWN_LINES.includes(t) && !CORRECTION_RE.test(t)) step.push({ type: "you", id: m.id, text: t });
		} else if (m.role === "assistant") {
			m.content.forEach((b, i) => {
				if (b.type === "text") {
					if (b.text.trim()) step.push({ type: "tutor", id: `${m.id}-${i}`, text: b.text.trim() });
					return;
				}
				if (b.type !== "toolCall") return;
				const said = failed.has(b.id) ? undefined : sendToUserText(b);
				if (said) step.push({ type: "tutor", id: `${m.id}-${i}`, text: said.trim() });
				else if (b.name === "plan_init" && planOk.has(b.id) && !planShown) {
					planShown = true;
					step.push({ type: "plan", id: b.id });
				} else if (ARTIFACT_KINDS.includes(b.name) && !settled.has(b.id)) {
					const done = ready.get(b.id);
					if (done) {
						step.push((done.failed ? null : artifactItem(b.id, b.name, done.result)) ?? { type: "failed", id: b.id, kind: b.name as LearnArtifactKind });
						return;
					}
					const title = (b.arguments as { title?: unknown } | undefined)?.title;
					step.push({ type: "making", id: b.id, kind: b.name as LearnArtifactKind, ...(typeof title === "string" && title ? { title } : {}) });
				}
			});
		} else if (m.role === "toolResult") {
			const d = answerOf(m);
			if (d) {
				if (d.kind === "explain") written.add(m.toolCallId);
				step = [answeredItem(m.toolCallId, m.toolName, d, callTypes.get(m.toolCallId))];
				steps.push(step);
			}
		} else if (m.role === "custom" && (m.customType === "subagent-steer" || m.customType === "subagent-abort")) {
			const d = (m.details ?? {}) as { kind?: unknown; toolCallId?: unknown; result?: unknown };
			if (typeof d.kind !== "string" || typeof d.toolCallId !== "string" || !ARTIFACT_KINDS.includes(d.kind)) continue;
			const made = m.customType === "subagent-steer" ? artifactItem(d.toolCallId, d.kind, d.result) : null;
			step.push(made ?? { type: "failed", id: d.toolCallId, kind: d.kind as LearnArtifactKind });
		}
	}
	// A written check's mark (v3.1) is the first line of the tutor's reply to it. It is taken off the words shown, always;
	// it marks the answer only when the answer was a check in the student's own words. When the tutor says something
	// before it (v4.1: "I'm making the plot you asked for"), the mark is the first part of the reply that opens with one.
	for (const s of steps) {
		const first = s[0];
		const reply = s.find((i): i is Extract<LearnItem, { type: "tutor" }> => i.type === "tutor" && verdictOf(i.text).verdict !== null);
		if (!reply) continue;
		const { verdict, rest } = verdictOf(reply.text);
		if (verdict === null) continue;
		if (rest) reply.text = rest;
		else s.splice(s.indexOf(reply), 1);
		if (first?.type === "answered" && written.has(first.id) && !first.guess && first.verdict === undefined) first.verdict = verdict;
	}
	// Still on its way from an earlier step: keep it in view (AFF-H).
	const last = steps.at(-1)!;
	const waiting: LearnItem[] = [];
	for (const s of steps.slice(0, -1)) {
		for (let i = s.length - 1; i >= 0; i--) if (s[i]!.type === "making") waiting.unshift(...s.splice(i, 1));
	}
	if (waiting.length) last.splice(last[0]?.type === "answered" ? 1 : 0, 0, ...waiting);
	return steps;
}

/** The plan as the screen draws it: prerequisites first, each idea done, current or still to come. */
export function learnPlan(tree: PlanTree | null | undefined, messages: readonly LhMessage[]): LearnPlanView | undefined {
	if (!tree || tree.nodes.length === 0) return undefined;
	const statuses = derivePlanStatusesLh(tree, messages);
	// A stable order: an idea comes after everything it needs, otherwise as the tutor wrote it.
	const needs = new Map(tree.nodes.map((n) => [n.id, new Set<string>()]));
	for (const e of tree.edges) needs.get(e.to)?.add(e.from);
	const placed = new Set<string>();
	const ordered: PlanTree["nodes"] = [];
	while (ordered.length < tree.nodes.length) {
		const next = tree.nodes.find((n) => !placed.has(n.id) && [...needs.get(n.id)!].every((p) => placed.has(p))) ?? tree.nodes.find((n) => !placed.has(n.id))!;
		placed.add(next.id);
		ordered.push(next);
	}
	const nodes = ordered.map((n) => ({ id: n.id, title: n.title, state: statuses.current === n.id ? ("current" as const) : statuses.visited.has(n.id) ? ("done" as const) : ("todo" as const) }));
	const at = nodes.findIndex((n) => n.state === "current");
	const next = nodes.slice(at + 1).find((n) => n.state === "todo") ?? nodes.find((n) => n.state === "todo");
	return {
		nodes,
		edges: tree.edges.map((e) => ({ from: e.from, to: e.to })),
		index: at + 1,
		total: nodes.length,
		...(at >= 0 ? { current: nodes[at]!.title, currentId: nodes[at]!.id } : {}),
		...(next ? { next: next.title } : {}),
	};
}

/**
 * The record as the plan reads it (v4.2.1). The plan's place comes from the questions the tutor has asked, and a
 * question LockedIn held back to ask for a mark (`markSkipped`) was never shown: left in, the idea it names would
 * read as reached, and a plan as finished, with nothing of it seen. It is the tutor's turn just before LockedIn's
 * line whose question was never answered, and `heldNow`, the one being held at this moment. A held question that is
 * shown after all, because no reply to LockedIn's line was kept (`shownNow`), counts like any other, and so does one
 * that was answered.
 */
function planRecord(messages: readonly LhMessage[], heldNow?: string, shownNow?: string): readonly LhMessage[] {
	const answered = new Set<string>();
	for (const m of messages) if (m.role === "toolResult" && answerOf(m)) answered.add(m.toolCallId);
	const held = new Set<string>(heldNow ? [heldNow] : []);
	let before: LhMessage | undefined;
	for (const m of messages) {
		if (m.role === "custom" && QUIET_MARKERS.includes(m.customType)) continue;
		if (m.role === "user" && before?.role === "assistant" && userText(m).trim() === LEARN_SAYS.markIt) {
			const asked = before.content.filter((b) => b.type === "toolCall" && (QUESTION_TOOLS as readonly string[]).includes(b.name));
			if (before.id !== shownNow && asked.length && asked.every((b) => b.type === "toolCall" && !answered.has(b.id))) held.add(before.id);
		}
		before = m;
	}
	return held.size ? messages.filter((m) => !(m.role === "assistant" && held.has(m.id))) : messages;
}

/** The current idea has had a Check answered. */
function currentChecked(tree: PlanTree, messages: readonly LhMessage[]): boolean {
	const current = derivePlanStatusesLh(tree, messages).current;
	if (!current) return false;
	const checks = new Set<string>();
	for (const m of messages) {
		if (m.role !== "assistant") continue;
		for (const b of m.content) {
			if (b.type !== "toolCall" || (b.name !== "quiz" && b.name !== "explain")) continue;
			const a = b.arguments as { nodeId?: unknown; type?: unknown } | undefined;
			if (a?.nodeId === current && a.type !== "predict") checks.add(b.id);
		}
	}
	return messages.some((m) => m.role === "toolResult" && checks.has(m.toolCallId) && answerOf(m) !== null);
}

/**
 * The tutor reacted to an answer (or to something it had made) and stopped
 * without the next step. In the middle of teaching that is a stall, not a
 * pause for the student: LockedIn says "Carry on." for them, once per stop.
 * It waits instead when the tutor ended on a question of its own, when the
 * student had just said something, and when it has already been asked.
 */
export function tutorOwesNextStep(messages: readonly LhMessage[]): boolean {
	let said = "";
	// The tutor has had its turn since whatever set it off. A turn that came back empty (seen with the real tutor, v3.1) counts: it is a stall.
	let replied = false;
	for (let i = messages.length - 1; i >= 0; i--) {
		const m = messages[i]!;
		if (m.role === "custom" && QUIET_MARKERS.includes(m.customType)) continue;
		if (m.role === "assistant") {
			if (m.stopReason === "error" || m.stopReason === "aborted") return false;
			// It asked its next question itself: nothing is owed.
			if (!replied && m.content.some((b) => b.type === "toolCall" && (QUESTION_TOOLS as readonly string[]).includes(b.name))) return false;
			if (!replied) said = m.content.flatMap((b) => (b.type === "text" ? [b.text] : sendToUserText(b) ? [sendToUserText(b)!] : [])).join("\n").trim();
			replied = true;
			continue;
		}
		if (!replied) return false;
		// What set this turn off.
		if (m.role === "toolResult" && !answerOf(m)) continue;
		if (/\?\s*$/.test(said)) return false;
		if (m.role === "toolResult") return true;
		return m.role === "custom" && (m.customType === "subagent-steer" || m.customType === "subagent-abort");
	}
	return false;
}

/**
 * The newest answer is a written check the tutor has not marked (v3.1): its
 * reply was empty, or carried no verdict line. LockedIn then asks for the
 * mark (LEARN_SAYS.markIt) instead of "Carry on.".
 */
export function unmarkedCheck(messages: readonly LhMessage[]): boolean {
	const first = learnSteps(messages).at(-1)?.[0];
	return first?.type === "answered" && !first.guess && !first.options.length && !first.dontKnow && first.verdict === undefined && first.written !== undefined && first.correct === undefined
		&& messages.some((m) => m.role === "toolResult" && m.toolCallId === first.id && answerOf(m)?.kind === "explain");
}

/**
 * The tutor has asked its next question while the written check before it is still unmarked (v4.2.1, V-130).
 * `tutorOwesNextStep` owes nothing here, because a question was asked, so the mark was never asked for and the
 * answer stayed unmarked for good: no feedback, and nothing in the student's record. LockedIn holds that question
 * back and sends LEARN_SAYS.markIt; the tutor marks and asks again. Once per answer: when the line has already
 * been sent since that answer, the question is shown.
 */
export function markSkipped(messages: readonly LhMessage[]): boolean {
	const pending = pendingQuestionOf(messages as LhMessage[]);
	if (!pending || !unmarkedCheck(messages)) return false;
	let answered = -1;
	for (let i = messages.length - 1; i >= 0 && answered < 0; i--) if (messages[i]!.role === "toolResult" && answerOf(messages[i]!)) answered = i;
	// The question must come after the answer: one posed beside the check, in the same turn, is not a skipped mark.
	const asked = messages.findIndex((m) => m.role === "assistant" && m.id === pending.messageId);
	if (answered < 0 || asked < answered) return false;
	return !messages.slice(answered + 1).some((m) => m.role === "user" && userText(m).trim() === LEARN_SAYS.markIt);
}

export interface LearnViewInput {
	messages: readonly LhMessage[];
	running: boolean;
	failure?: string;
	session: CompanionSession;
	lecture: Pick<Lecture, "id" | "title" | "module">;
	tree: PlanTree | null | undefined;
	now: Date;
	/** Finished pictures, demos and look-ups the engine has not handed to the chat yet. */
	made?: readonly LearnMade[];
	/** The open question is held back while the tutor is asked to mark the answer before it (v4.2.1, `markSkipped`): the screen waits. */
	holdQuestion?: boolean;
}

/** LearnHarness chat record → the Learn screen's state. Never carries an open question's answer. */
export function mapLearnView(input: LearnViewInput): SessionView {
	const { messages, running, session, lecture, tree, now, made } = input;
	const learn = session.spec.learn ?? { scope: "lecture" as const, minutes: LEARN_RULES.defaultMinutes };
	const steps = learnSteps(messages, made);
	const step = [...steps.at(-1)!];
	const pending = pendingQuestionOf(messages as LhMessage[]);
	// A question held back for a mark does not move the plan. It never sends a session that is teaching back to agreeing its plan.
	const counted = planRecord(messages, input.holdQuestion ? pending?.messageId : undefined, running || input.holdQuestion ? undefined : pending?.messageId);
	const whole = learnPlan(tree, messages);
	const shown = counted === messages ? whole : learnPlan(tree, counted);
	const [plan, planMessages] = shown && shown.index > 0 ? [shown, counted] : [whole, messages];
	const probed = hasProbeDone(messages as LhMessage[]);
	const phase = !probed ? ("probe" as const) : plan && plan.index > 0 ? ("teach" as const) : ("plan" as const);
	const supported = !!pending && (QUESTION_TOOLS as readonly string[]).includes(pending.tool);
	const answered = steps.length - 1;
	const finished = !!tree && !!plan && plan.nodes.every((n) => n.state !== "todo") && currentChecked(tree, planMessages);
	const from = session.sittingFrom ?? session.openedAt;
	const endsAt = from ? new Date(new Date(from).getTime() + learn.minutes * 60_000) : null;

	if (pending && supported) {
		(session.asides ?? []).filter((a) => a.questionId === pending.toolCallId).forEach((a, i) => step.push({ type: "aside", id: `${pending.toolCallId}-${i}`, ask: a.ask, answer: a.answer }));
	}

	const cited = new Set<number>();
	for (const item of step) {
		if (item.type === "tutor") for (const n of parseSlideRefs(item.text)) cited.add(n);
		else if (item.type === "answered") for (const n of parseSlideRefs(item.explanation)) cited.add(n);
		else if (item.type === "aside") for (const n of parseSlideRefs(item.answer)) cited.add(n);
	}

	const slideAt = learnSlideAt(step);
	const where = learnWhere(messages as LhMessage[]);
	const marks = writtenMarks(messages as LhMessage[]);
	const base: SessionView = {
		id: session.id,
		engine: "learnharness",
		kind: session.spec.kind,
		mode: session.spec.mode,
		lecture: { id: lecture.id, title: lecture.title, module: lecture.module },
		goal: LEARN_COPY.goal(learn.minutes),
		status: "preparing",
		answered,
		budget: session.budget,
		canHint: false,
		slideRefs: [...cited].sort((a, b) => a - b),
		learn: {
			phase,
			step,
			earlier: steps.length - 1,
			...(plan ? { plan } : {}),
			minutes: learn.minutes,
			...(endsAt ? { endsAt: endsAt.toISOString() } : {}),
			timeUp: !!endsAt && now.getTime() >= endsAt.getTime(),
			finished,
			...(slideAt !== null ? { slideAt } : {}),
			...(where ? { where } : {}),
			...(marks.length ? { marks } : {}),
		},
	};

	if (input.failure || session.state === "error") return { ...base, status: "error", error: session.error ?? input.failure ?? "engine_error" };
	if (session.state === "done") {
		return { ...base, status: "done", learn: { ...base.learn!, covered: (plan?.nodes ?? []).filter((n) => n.state !== "todo").map((n) => n.title) } };
	}
	const spoken = messages.some((m) => m.role === "assistant");
	// While the tutor is writing, no question is open: one still on the record was set aside by what the student just said.
	if (running) return spoken ? { ...base, status: "thinking", activity: LEARN_COPY.writing } : { ...base, status: "preparing", activity: LEARN_COPY.reading(lecture.module) };
	if (pending && supported && input.holdQuestion) return { ...base, status: "thinking", activity: LEARN_COPY.writing };
	if (pending && supported) {
		const qd = questionDataFromCall(pending.toolCallId, pending.tool, pending.input);
		const canHint = qd.kind === "quiz" && sideSegmentId(messages as LhMessage[], pending.messageId) !== null;
		const question = toSessionQuestion(qd, pending.tool);
		const at = learnSlideAt(step, question);
		return { ...base, status: "question", question, canHint, learn: { ...base.learn!, ...(at !== null ? { slideAt: at } : {}) } };
	}
	if (pending) return { ...base, status: "error", error: `unsupported_question:${pending.tool}` };

	if (!spoken) return session.state === "preparing" ? { ...base, status: "preparing", activity: LEARN_COPY.reading(lecture.module) } : { ...base, status: "error", error: "no_question" };
	// Nothing is running. If the newest thing in the lesson is the tutor's own words, it is waiting for the student.
	// Anything else (an answer, a message, a hand-over, something just made) means its next turn is about to start.
	const newest = [...messages].reverse().find((m) => !(m.role === "custom" && QUIET_MARKERS.includes(m.customType)));
	// The opening questions are over but the teaching turn has not begun: the hand-over takes a moment, and its words are still to come.
	const handover = messages.findIndex((m) => m.role === "custom" && m.customType === "probe-handoff");
	const handingOver = probed && !(handover >= 0 && messages.slice(handover + 1).some((m) => m.role === "assistant"));
	if (!handingOver && newest?.role === "assistant" && newest.stopReason !== "error" && newest.stopReason !== "aborted") return { ...base, status: "reply" };
	// A turn that never started (the app was closed mid-step) must not leave the student waiting: they can carry on.
	const age = typeof newest?.timestamp === "number" ? now.getTime() - newest.timestamp : 0;
	if (age > LEARN_RULES.stalledMs) return { ...base, status: "reply" };
	return { ...base, status: "thinking", activity: LEARN_COPY.writing };
}

/**
 * Every written check the tutor has marked in this session (v3.1), for the
 * student's record: the idea, the question, what they wrote, the answer the
 * tutor committed before asking, and its mark. A guess is never in it.
 */
export function writtenMarks(messages: readonly LhMessage[]): WrittenMark[] {
	const calls = new Map<string, { nodeId?: string; correctAnswer?: string }>();
	for (const m of messages) {
		if (m.role !== "assistant") continue;
		for (const b of m.content) {
			if (b.type !== "toolCall" || b.name !== "explain") continue;
			const a = (b.arguments ?? {}) as { nodeId?: unknown; correctAnswer?: unknown };
			calls.set(b.id, { ...(typeof a.nodeId === "string" ? { nodeId: a.nodeId } : {}), ...(typeof a.correctAnswer === "string" ? { correctAnswer: a.correctAnswer } : {}) });
		}
	}
	const out: WrittenMark[] = [];
	const answers = new Map<string, QuestionAnswerData>();
	for (const m of messages) if (m.role === "toolResult") { const d = answerOf(m); if (d) answers.set(m.toolCallId, d); }
	for (const step of learnSteps(messages)) {
		const first = step[0];
		if (first?.type !== "answered" || first.verdict === undefined || first.guess) continue;
		const call = calls.get(first.id);
		const d = answers.get(first.id);
		if (!call || !d) continue;
		out.push({ questionId: first.id, ...(call.nodeId ? { nodeId: call.nodeId } : {}), questionText: first.stem, written: first.written ?? "", committed: d.committed ?? call.correctAnswer ?? "", verdict: first.verdict, answeredAt: d.answeredAt });
	}
	return out;
}

// ─── the first step and "Where you are" (v3.1) ───────────────────────────────

/**
 * What the first step of a Learn session suggests, from the student's own
 * module: the unit they started from, where they stopped, this week's unit,
 * what is waiting to be revisited, and working through a sheet. Tapping one
 * fills in the goal; nothing here calls the AI.
 */
export function intentSuggestions(input: {
	unit: { title: string; week: number } | null;
	stopped: { idea: string; unit: string } | null;
	thisWeek: readonly { title: string; week: number }[];
	revisit: readonly string[];
}): IntentSuggestion[] {
	const out: IntentSuggestion[] = [];
	if (input.unit) out.push({ id: "unit", ...LEARN_COPY.intent.unit(input.unit.title) });
	if (input.stopped) out.push({ id: "stopped", ...LEARN_COPY.intent.stopped(input.stopped.idea, input.stopped.unit) });
	const week = input.thisWeek.find((u) => u.title !== input.unit?.title);
	if (week) out.push({ id: "week", ...LEARN_COPY.intent.week(week.title) });
	if (input.revisit.length) {
		const named = input.revisit.slice(0, LEARN_RULES.revisitNamed);
		const more = input.revisit.length - named.length;
		out.push({ id: "revisit", ...LEARN_COPY.intent.revisit(input.revisit.length, `${named.join(", ")}${more > 0 ? ` and ${more} more` : ""}`) });
	}
	out.push({ id: "sheet", ...LEARN_COPY.intent.sheet, attach: true });
	return out;
}

/** What the tutor said of one idea, as a level. It is told to start with "Solid", "Shaky", "Not yet" or "Not asked"; the older phrases are read too. */
export function whereLevel(said: string): WhereLevel {
	const t = said.trim().toLowerCase();
	if (/^(solid|got it)/.test(t)) return "solid";
	if (/^(shaky|right but)/.test(t)) return "shaky";
	if (/^not yet/.test(t)) return "notyet";
	return "unchecked";
}

/**
 * "Where you are": the check's hand-over as blocks, basic first, or null
 * while the check is still running. A correction the student sent
 * (LEARN_SAYS.correct) overrides the tutor's reading of that idea.
 */
export function learnWhere(messages: readonly LhMessage[]): LearnWhere[] | null {
	let strands: { strand?: unknown; assessment?: unknown }[] | null = null;
	const corrections = new Map<string, WhereLevel>();
	for (const m of messages) {
		if (m.role === "assistant") {
			for (const b of m.content) {
				if (b.type !== "toolCall" || b.name !== "probe_done" || strands) continue;
				const given = (b.arguments as { assessment?: { strands?: unknown } } | undefined)?.assessment?.strands;
				if (Array.isArray(given)) strands = given as { strand?: unknown; assessment?: unknown }[];
			}
		} else if (m.role === "user") {
			const c = CORRECTION_RE.exec(userText(m).trim());
			if (c) corrections.set(c[1]!, c[2] === "not yet" ? "notyet" : (c[2] as WhereLevel));
		}
	}
	if (!strands || !hasProbeDone(messages as LhMessage[])) return null;
	const named = new Set<string>();
	const fromCheck = strands.flatMap((s): LearnWhere[] => {
		const title = typeof s.strand === "string" ? s.strand.trim() : "";
		if (!title) return [];
		const said = typeof s.assessment === "string" ? s.assessment.trim() : "";
		const note = said.replace(/^(solid|shaky|not yet|not asked|not checked|got it, and sure|right but guessing)\s*[:.,;-]?\s*/i, "").trim();
		const fixed = corrections.get(title);
		named.add(title);
		return [{ title, level: fixed ?? whereLevel(said), ...(note && !fixed ? { note } : {}), ...(fixed ? { corrected: true } : {}) }];
	}).slice(0, LEARN_RULES.whereMax);
	// A step of the plan the check said nothing about, changed by the student (v3.1.1): their word on it is kept too.
	const own = [...corrections].filter(([title]) => !named.has(title)).map(([title, level]): LearnWhere => ({ title, level, corrected: true }));
	return [...fromCheck, ...own];
}

const ideaWords = (title: string) => new Set(title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").split(" ").filter((x) => x.length > 2 && !["and", "the", "for", "with", "from"].includes(x)));

/**
 * One plan (v3.1.1): each step with what the check found for it. A step and
 * a checked idea are matched by name, loosely (the tutor is told to use the
 * same names, and mostly does); each checked idea goes to one step, the
 * closest. `have`: ideas found solid that the plan leaves out. `also`:
 * anything else the check found that matches no step, so nothing is lost.
 */
export function planWithLevels(plan: LearnPlanView, where: readonly LearnWhere[] | null | undefined): { steps: LeveledStep[]; have: LearnWhere[]; also: LearnWhere[] } {
	const steps: LeveledStep[] = plan.nodes.map((n) => ({ ...n }));
	if (!where?.length) return { steps, have: [], also: [] };
	const stepWords = steps.map((s) => ideaWords(s.title));
	const score = (a: Set<string>, b: Set<string>) => {
		const shared = [...a].filter((x) => b.has(x)).length;
		// Of the shorter name: "Mixed strategies" is the same idea as "Mixed strategies and guaranteed payoffs".
		const least = Math.min(a.size, b.size);
		// One shared word is not the same idea ("Generator inputs" is not "GAN roles and generator objective"), unless it is the whole of the shorter name.
		if (least === 0 || (shared < 2 && shared < least)) return 0;
		return shared / least + shared / (a.size + b.size - shared) / 100;
	};
	const pairs = where.flatMap((w, wi) => stepWords.map((words, si) => ({ wi, si, s: score(ideaWords(w.title), words) }))).filter((p) => p.s >= LEARN_RULES.sameIdea).sort((a, b) => b.s - a.s || a.si - b.si);
	const usedW = new Set<number>();
	const usedS = new Set<number>();
	for (const p of pairs) {
		if (usedW.has(p.wi) || usedS.has(p.si)) continue;
		usedW.add(p.wi);
		usedS.add(p.si);
		const w = where[p.wi]!;
		steps[p.si] = { ...steps[p.si]!, level: w.level, ...(w.note ? { note: w.note } : {}), ...(w.corrected ? { corrected: true } : {}), checked: w.title };
	}
	const rest = where.filter((_, i) => !usedW.has(i));
	return { steps, have: rest.filter((w) => w.level === "solid"), also: rest.filter((w) => w.level !== "solid" && w.level !== "unchecked") };
}

/** The stage a Learn session is at, named on screen (v3.1.1), or null when it is over. */
export function learnStage(v: { phase: "probe" | "plan" | "teach"; status: string; question?: { role?: string; guess?: boolean } | null | undefined }): LearnStage | null {
	if (v.status === "done" || v.status === "error") return null;
	if (v.phase === "probe") return "level";
	if (v.phase === "plan") return "plan";
	if (v.status === "question" && v.question) return v.question.role === "predict" || v.question.guess ? "guess" : "check";
	return "learn";
}

/**
 * The slide to show beside a Learn step (v3.1): the one the open question
 * names, else the latest one the tutor cited in the step, in reading order.
 * Not the lowest, and not from the question's own explanation, which the
 * student has not seen yet.
 */
export function learnSlideAt(step: readonly LearnItem[], question?: { stem?: string } | null): number | null {
	const own = lastSlideRef(question?.stem);
	if (own !== null) return own;
	for (let i = step.length - 1; i >= 0; i--) {
		const item = step[i]!;
		const text = item.type === "tutor" ? item.text : item.type === "answered" ? item.explanation : item.type === "aside" ? item.answer : undefined;
		const n = lastSlideRef(text);
		if (n !== null) return n;
	}
	return null;
}

// ─── a study block: Learn or Practise ───────────────────────────────────────

export interface BlockSuggestion {
	study: StudyMode;
	/** Why this mode: part-way through, not learned yet, learned already, or no AI connected. */
	why: "unfinished" | "not-yet" | "learned" | "no-ai";
	/** The Learn session to pick up, when there is one. */
	resume?: string;
	/** The other mode, when it can run: the student can always choose it instead (AFF-N). */
	other: StudyMode | null;
}

/** Does this Learn session teach that lecture? A week session covers several. */
export const learnCovers = (s: CompanionSession, lectureId: string): boolean => !!s.spec.learn && (s.spec.lectureId === lectureId || (s.spec.learn.lectureIds ?? []).includes(lectureId));

/**
 * What a study block opens (step 5). Learn while the lecture is part-way
 * through or not learned yet; Practise once it has been learned. The other
 * mode is offered beside it whenever it can run.
 */
export function suggestForBlock(input: { lectureId: string; sessions: readonly CompanionSession[]; now: Date; canLearn: boolean; canPractise: boolean }): BlockSuggestion {
	const { lectureId, sessions, now, canLearn, canPractise } = input;
	if (!canLearn) return { study: "practise", why: "no-ai", other: null };
	const mine = sessions.filter((s) => learnCovers(s, lectureId));
	const fresh = (s: CompanionSession) => now.getTime() - new Date(s.endedAt ?? s.lastActivityAt ?? s.openedAt ?? s.createdAt).getTime() <= RESUME_RULES.offerDays * 86_400_000;
	const unfinished = [...mine].reverse().find((s) => !!s.chatId && (s.state === "stopped" || s.state === "active") && fresh(s));
	const other = (study: StudyMode): StudyMode | null => (study === "learn" ? (canPractise ? "practise" : null) : "learn");
	if (unfinished) return { study: "learn", why: "unfinished", resume: unfinished.id, other: other("learn") };
	if (!mine.some((s) => s.state === "done")) return { study: "learn", why: "not-yet", other: other("learn") };
	return canPractise ? { study: "practise", why: "learned", other: "learn" } : { study: "learn", why: "learned", other: null };
}

// ─── a typed goal → topics in the module ────────────────────────────────────

export interface LearnTopic {
	lectureId: string;
	/** Set for an idea inside a lecture; unset for the lecture itself. */
	nodeId?: string;
	title: string;
	week: number;
}

const FILLER = new Set(["the", "and", "but", "for", "with", "from", "that", "this", "want", "need", "learn", "cover", "about", "have", "seen", "cant", "can", "not", "dont", "how", "what", "why", "its", "ive", "one", "find", "get", "just", "bit", "some", "more", "again", "really", "understand", "know", "did", "does", "any", "all", "you", "are", "was", "will"]);
const words = (s: string) => s.toLowerCase().replace(/['’]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
const stem = (w: string) => w.replace(/(ies|es|s|y)$/, "");

function wordMatches(q: string, t: string): boolean {
	if (t.startsWith(q)) return true;
	const a = stem(q);
	return a.length >= 3 && a === stem(t);
}

/**
 * Topics in a module that a typed goal is about (the start sheet): the
 * student's words against lecture titles and idea titles. No AI and no wait.
 * Filler words never match by themselves; a lecture comes before its ideas
 * when they match equally well.
 */
export function matchTopics<T extends LearnTopic>(query: string, topics: readonly T[], limit: number = LEARN_RULES.suggestions): T[] {
	const q = words(query).filter((w) => !FILLER.has(w) && w.length >= 3);
	if (q.length === 0) return [];
	const scored = topics
		.map((t, i) => {
			const tw = words(t.title);
			return { t, i, score: q.filter((w) => tw.some((x) => wordMatches(w, x))).length };
		})
		.filter((x) => x.score > 0);
	scored.sort((a, b) => b.score - a.score || Number(!!a.t.nodeId) - Number(!!b.t.nodeId) || a.i - b.i);
	return scored.slice(0, limit).map((x) => x.t);
}

// ─── a demo the tutor built ─────────────────────────────────────────────────

/** Tells the page how tall the demo is, so its frame fits it. Runs inside the demo's own sandbox. */
const DEMO_SIZE_SCRIPT = `<script>(function(){var post=function(){try{parent.postMessage({type:"li-demo-height",height:Math.ceil(document.documentElement.scrollHeight)},"*")}catch(e){}};if(typeof ResizeObserver!=="undefined"){new ResizeObserver(post).observe(document.documentElement)}window.addEventListener("load",post);setTimeout(post,60);setTimeout(post,500)})();</script>`;

/**
 * The document for a demo's frame. The frame is sandboxed with scripts only:
 * no access to the app, its storage or the student's data.
 */
export function learnDemoDoc(html: string): string {
	return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, () => `${DEMO_SIZE_SCRIPT}</body>`) : `${html}${DEMO_SIZE_SCRIPT}`;
}

/** A demo's reported height, kept within sensible bounds; null for any other message. */
export function learnDemoHeight(data: unknown): number | null {
	const d = data as { type?: unknown; height?: unknown } | null;
	if (!d || d.type !== "li-demo-height" || typeof d.height !== "number" || !Number.isFinite(d.height) || d.height <= 0) return null;
	return Math.min(Math.max(Math.round(d.height), 120), 1_400);
}
