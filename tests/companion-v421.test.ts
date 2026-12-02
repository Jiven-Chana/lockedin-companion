/**
 * v4.2.1: stability fixes after a stress test of v4.2.0's rules (2 Dec 2026),
 * and two faults Jiven hit himself. Nothing new; each case here failed before.
 *
 *  1. Quiet hours that start after midnight (00:30 to 08:00, 02:00 to 10:00)
 *     were read as "awake all day": Plan my week, Autofill and the "move to"
 *     times put blocks inside them. The day now runs from their end to
 *     midnight (V-128).
 *  2. parseSlideRefs took seconds on "(Slide" and a long run of spaces.
 *  3. The verdict line was read only in one exact form (V-129).
 *  4. A tutor that answered a written check with its next question, and no
 *     mark, was never asked for the mark (V-130).
 *  5. Twelve files attached to a session that takes five said so seven times.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	ATTACH_COPY,
	ATTACH_RULES,
	DEFAULT_PREFS,
	LEARN_SAYS,
	PLAN_RULES,
	attachNote,
	freeGapsOn,
	freeTimes,
	inQuietHours,
	inQuietSpan,
	lastSlideRef,
	learnSteps,
	mapLearnView,
	markSkipped,
	moveTimes,
	parseSlideRefs,
	placementProblem,
	proposeWeek,
	tutorOwesNextStep,
	unmarkedCheck,
	verdictOf,
	wakingWindow,
	writtenMarks,
	type CompanionSession,
	type Lecture,
	type PlanInput,
	type StudyBlock,
} from "../src/core/companion/index.ts";
import type { PlanTree } from "../src/core/contracts.ts";
import type { ChatInput } from "../src/core/input-events.ts";
import { newAnswerResult, newHandoffMessage, newUserMessage, type LhMessage } from "../src/core/native-messages.ts";
import { LearnHarnessEngine, type LhPort, type LhSendResult } from "../src/server/companion/engines/learnharness.ts";
import { assistant, text } from "./helpers/companion-lh.ts";

// ─── 1. quiet hours that start after midnight ────────────────────────────────

/** Mon 23 Nov 2026 is the week planned, as in the planner's own tests. */
const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m);
const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const lecture = (id: string, d: number, h: number, hours = 2): Lecture => ({ id, module: "NC", title: id, week: 8, order: 1, start: at(d, h).toISOString(), end: at(d, h + hours).toISOString(), kind: "lecture", hasMaterials: true });
const plan = (over: Partial<PlanInput> = {}): PlanInput => ({
	week: at(23, 0), now: at(23, 0), lectures: [], quietHours: DEFAULT_PREFS.quietHours, targetMinutes: 500, blockMinutes: 50,
	existing: [], lastWeek: [], focus: [], newId: (i) => `p${i}`, ...over,
});
const startOf = (b: Pick<StudyBlock, "date" | "start">) => new Date(`${b.date}T${b.start}:00`);
const endOf = (b: Pick<StudyBlock, "date" | "start" | "minutes">) => new Date(startOf(b).getTime() + b.minutes * 60_000);
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

describe("the waking window of a day (v4.2.1, V-128)", () => {
	const day = at(24, 12);
	const cases: Array<[string, { from: string; to: string }, string, string, number]> = [
		// name, quiet hours, the window's start, its end, and how many days on the end is
		["evening to morning, the usual: unchanged", { from: "22:00", to: "08:00" }, "08:00", "22:00", 0],
		["late evening to mid-morning: unchanged", { from: "23:30", to: "10:15" }, "10:15", "23:30", 0],
		["starting after midnight: from their end to midnight", { from: "00:30", to: "08:00" }, "08:00", "00:00", 1],
		["a night owl's", { from: "02:00", to: "10:00" }, "10:00", "00:00", 1],
		["starting at midnight exactly", { from: "00:00", to: "08:00" }, "08:00", "00:00", 1],
		["in the afternoon", { from: "13:00", to: "15:00" }, "15:00", "00:00", 1],
		["none at all (they start and end together): the whole day", { from: "09:00", to: "09:00" }, "00:00", "00:00", 1],
	];
	for (const [name, quiet, start, end, daysOn] of cases) {
		it(name, () => {
			const w = wakingWindow(day, quiet);
			assert.deepEqual([hm(w.start), w.start.getDate(), hm(w.end), w.end.getDate()], [start, 24, end, 24 + daysOn]);
		});
	}
	it("the window never holds a quiet minute, whatever the hours", () => {
		for (let from = 0; from < 24 * 60; from += 45) {
			for (let to = 0; to < 24 * 60; to += 45) {
				const quiet = { from: clock(from), to: clock(to) };
				const w = wakingWindow(day, quiet);
				for (let t = w.start.getTime(); t < w.end.getTime(); t += 15 * 60_000) assert.equal(inQuietHours(new Date(t), quiet), false, `${quiet.from} to ${quiet.to} at ${hm(new Date(t))}`);
			}
		}
	});
});

describe("nothing is planned inside quiet hours that start after midnight (v4.2.1)", () => {
	const owl = { from: "02:00", to: "10:00" };
	const justAfter = { from: "00:30", to: "08:00" };

	it("Plan my week and Autofill: every block starts at or after their end, and ends by midnight", () => {
		for (const quietHours of [owl, justAfter, { from: "00:00", to: "08:00" }]) {
			const r = proposeWeek(plan({ quietHours, lectures: [lecture("l1", 23, 11), lecture("l2", 25, 14)] }));
			assert.ok(r.proposals.length >= 5, `${quietHours.from}: ${r.proposals.length} blocks`);
			for (const p of r.proposals) {
				assert.ok(mins(p.start) >= mins(quietHours.to), `${quietHours.from} to ${quietHours.to}: a block at ${p.start}`);
				assert.equal(endOf(p).getTime() <= new Date(`${p.date}T00:00:00`).getTime() + 24 * 3_600_000, true, `a block at ${p.start} runs past midnight`);
			}
		}
	});
	it("before the fix a block went at 08:00 with quiet hours until 10:00: the first block of a free week is at 10:00", () => {
		const r = proposeWeek(plan({ quietHours: owl, targetMinutes: 50 }));
		assert.deepEqual(r.proposals.map((p) => p.start), ["10:00"]);
	});
	it("the \"move to\" times: later today, this evening, tomorrow and the next free time are all outside them", () => {
		const mine: StudyBlock = { id: "b1", date: "2026-11-23", start: "11:00", minutes: 50, status: "accepted", source: "student" };
		for (const hour of [0, 1, 3, 9, 12, 22]) {
			const moves = moveTimes({ block: mine, now: at(23, hour), lectures: [], quietHours: owl, blocks: [mine] });
			assert.ok(moves.length > 0, `at ${hour}:00`);
			for (const m of moves) assert.ok(mins(m.start) >= mins(owl.to), `at ${hour}:00, ${m.kind}: ${m.start}`);
		}
	});
	it("the phone's free times too", () => {
		const free = freeTimes({ now: at(23, 1), lectures: [], quietHours: owl, blocks: [], minutes: 50, days: 4 });
		assert.equal(free.length, 4);
		for (const f of free) assert.ok(mins(f.start) >= mins(owl.to), f.start);
	});
	it("the usual hours plan exactly as before: the first block of a free week is at 08:00", () => {
		assert.deepEqual(proposeWeek(plan({ targetMinutes: 50 })).proposals.map((p) => p.start), ["08:00"]);
	});

	it("free time for nudges starts at their end too, not at midnight", () => {
		const gaps = freeGapsOn({ lectures: [lecture("l1", 24, 12)], blocks: [] }, at(24, 9), owl);
		assert.deepEqual(gaps.map((g) => `${hm(g.start)}-${hm(g.end)}`), ["10:00-12:00", "14:00-00:00"]);
	});

	// 300 weeks, the same every run: quiet hours anywhere in the day, lectures, a routine, blocks already kept.
	it("random weeks: every block the planner suggests is one a student could have put there by hand", () => {
		let seed = 20261202;
		const rnd = () => {
			seed = (seed + 0x6d2b79f5) | 0;
			let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
		const pick = (n: number) => Math.floor(rnd() * n);
		let placed = 0;
		for (let week = 0; week < 300; week++) {
			const from = pick(48) * 15; // 00:00 to 11:45
			const to = from + 15 + pick(40) * 15; // later the same day
			const quietHours = { from: clock(from), to: clock(Math.min(to, 23 * 60 + 45)) };
			const lectures = Array.from({ length: pick(8) }, (_, i) => lecture(`l${i}`, 23 + pick(7), 8 + pick(10), 1 + pick(2)));
			const commitments = Array.from({ length: pick(3) }, (_, i) => ({ id: `c${i}`, label: "Work", weekdays: [1 + pick(7)], start: clock((8 + pick(8)) * 60), end: clock((17 + pick(5)) * 60) }));
			const blockMinutes = [25, 40, 50, 90][pick(4)]!;
			const now = at(23 + pick(5), pick(24), pick(4) * 15);
			const input = plan({ quietHours, lectures, routine: { commitments, energy: (["morning", "afternoon", "evening"] as const).filter(() => rnd() < 0.4) }, blockMinutes, targetMinutes: 100 + pick(8) * 100, now, week: now });
			const r = proposeWeek(input);
			const mine: StudyBlock = { id: "mine", date: "2026-11-24", start: "23:00", minutes: blockMinutes, status: "accepted", source: "student" };
			const offered: Pick<StudyBlock, "id" | "date" | "start" | "minutes">[] = [
				...r.proposals,
				...moveTimes({ block: mine, now, lectures, routine: { commitments, energy: [] }, quietHours, blocks: [mine] }).map((m, i) => ({ id: `m${i}`, date: m.date, start: m.start, minutes: blockMinutes })),
				...freeTimes({ now, lectures, routine: { commitments, energy: [] }, quietHours, blocks: [], minutes: blockMinutes }).map((f, i) => ({ id: `f${i}`, date: f.date, start: f.start, minutes: blockMinutes })),
			];
			for (const b of offered) {
				const say = `week ${week}, quiet ${quietHours.from} to ${quietHours.to}: ${b.id} on ${b.date} at ${b.start} for ${b.minutes}`;
				assert.ok(mins(b.start) >= mins(quietHours.to), `${say}: before quiet hours end`);
				for (let t = startOf(b).getTime(); t < endOf(b).getTime(); t += 5 * 60_000) assert.equal(inQuietHours(new Date(t), quietHours), false, `${say}: a quiet minute`);
				assert.equal(placementProblem({ block: b, lectures, commitments, blocks: [], quietHours }), null, say);
				placed++;
			}
		}
		assert.ok(placed > 2_000, `${placed} blocks and times were checked`);
	});
});

describe("moving a block by hand: refused where it touches quiet hours, and only there (v4.2.1)", () => {
	const problem = (quietHours: { from: string; to: string }, start: string, minutes = 50) =>
		placementProblem({ block: { id: "b", date: "2026-11-24", start, minutes }, lectures: [], commitments: [], blocks: [], quietHours });
	const cases: Array<[string, { from: string; to: string }, string, ReturnType<typeof placementProblem>]> = [
		["the usual hours, before they end", DEFAULT_PREFS.quietHours, "07:30", "quiet"],
		["the usual hours, the minute they end", DEFAULT_PREFS.quietHours, "08:00", null],
		["the usual hours, ending the minute they start", DEFAULT_PREFS.quietHours, "21:10", null],
		["the usual hours, running into them", DEFAULT_PREFS.quietHours, "21:30", "quiet"],
		["02:00 to 10:00, at 00:30: awake, so it may go there", { from: "02:00", to: "10:00" }, "00:30", null],
		["02:00 to 10:00, ending the minute they start", { from: "02:00", to: "10:00" }, "01:10", null],
		["02:00 to 10:00, running into them", { from: "02:00", to: "10:00" }, "01:30", "quiet"],
		["02:00 to 10:00, inside them (allowed before the fix)", { from: "02:00", to: "10:00" }, "04:00", "quiet"],
		["02:00 to 10:00, starting before they end (allowed before the fix)", { from: "02:00", to: "10:00" }, "09:30", "quiet"],
		["02:00 to 10:00, the minute they end", { from: "02:00", to: "10:00" }, "10:00", null],
		["02:00 to 10:00, late evening", { from: "02:00", to: "10:00" }, "22:30", null],
		["02:00 to 10:00, across midnight", { from: "02:00", to: "10:00" }, "23:30", "past-midnight"],
		["no quiet hours", { from: "09:00", to: "09:00" }, "03:00", null],
	];
	for (const [name, quiet, start, expected] of cases) it(name, () => assert.equal(problem(quiet, start), expected));

	it("for the usual hours the new rule and the old one never disagree", () => {
		const day = new Date("2026-11-24T12:00:00");
		for (let from = 12 * 60; from < 24 * 60; from += 30) {
			for (let to = 0; to < from; to += 30) {
				const quiet = { from: clock(from), to: clock(to) };
				const w = wakingWindow(day, quiet);
				for (let s = 0; s < 24 * 60; s += 20) {
					for (const len of [25, 50, 90]) {
						if (s + len > 24 * 60) continue;
						const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, s);
						const end = new Date(start.getTime() + len * 60_000);
						assert.equal(inQuietSpan(day, start, end, quiet), start < w.start || end > w.end, `${quiet.from} to ${quiet.to}, ${clock(s)} for ${len}`);
					}
				}
			}
		}
	});
});

// ─── 2. slide references ─────────────────────────────────────────────────────

describe("slide references are read in one pass (v4.2.1)", () => {
	const cases: Array<[string, number[]]> = [
		["(Slide 4)", [4]],
		["(Slides 4–5)", [4, 5]],
		["(Slides 4-6)", [4, 5, 6]],
		["(Slide 4, 6)", [4, 6]],
		["(Slides 4, 6 and 9)", [4, 6, 9]],
		["(Slides 2 & 3)", [2, 3]],
		["( slide   12 )", [12]],
		["(SLIDES 7 – 9 , 11)", [7, 8, 9, 11]],
		["see (Slide 3) and then (Slide 1).", [1, 3]],
		["(Slide 4\n, 5)", [4, 5]],
		["(Slide4)", []],
		["(Slide four)", []],
		["(Slide 4", []],
		["Slide 4)", []],
		["(Slide 4 5)", []],
		["(Slide 0)", []],
		["(Slide 4 and)", []],
		["(Slide and 4)", []],
		["(Slides 4 and 5 and 6)", []],
		["(Slide )", []],
		["(Slide  )", []],
	];
	for (const [said, expected] of cases) it(JSON.stringify(said), () => assert.deepEqual(parseSlideRefs(said), expected));

	const spaces = " ".repeat(20_000);
	const slow: Array<[string, string]> = [
		["\"(Slide\" and 20,000 spaces, never closed (2,000 took 2.4 seconds)", `(Slide${spaces}`],
		["a number, then the spaces", `(Slide 4${spaces}`],
		["\"and\", then the spaces", `(Slide 4 and${spaces}`],
		["\"and\" a number, then the spaces", `(Slide 4 and 5${spaces}`],
		["the spaces, then a letter and a bracket", `(Slide${spaces}x)`],
		["a long list, never closed", `(Slides ${"1, 2 – 3 ".repeat(4_000)}`],
		["many of them", `(Slide${" ".repeat(200)}`.repeat(200)],
	];
	for (const [name, said] of slow) {
		it(`quick on ${name}`, () => {
			const t0 = performance.now();
			assert.deepEqual(parseSlideRefs(said), []);
			assert.equal(lastSlideRef(said), null);
			const ms = performance.now() - t0;
			assert.ok(ms < 500, `${ms.toFixed(0)} ms`);
		});
	}
	// Found by the review: the last reference was still found by a pattern that read to the end of the text from every opening that never closes.
	it("the last reference: openings that never close do not slow it", () => {
		const t0 = performance.now();
		assert.equal(lastSlideRef("(Slide 3 ".repeat(20_000)), null);
		assert.equal(lastSlideRef(`(Slide 7) ${"(Slide 3 ".repeat(20_000)}`), 7);
		assert.equal(lastSlideRef(`${"(Slide 3 ".repeat(20_000)})`), 3);
		assert.equal(lastSlideRef(`(${" ".repeat(50_000)}`.repeat(4)), null);
		assert.ok(performance.now() - t0 < 500, `${Math.round(performance.now() - t0)} ms`);
	});
	const lasts: Array<[string, number | null]> = [
		["See (Slide 12) and then (Slide 4).", 4],
		["(Slides 3-5) then (slide 9, 2)", 9],
		["(Slide 3 (and 4)) after", 3],
		["(Slide 3 (Slide 4)", 3],
		["(Slide 5) (Slide x)", 5],
		["(Slide 5) (Slide 0)", 5],
		["(Slide 5) (Slide 8", 5],
		["( \n Slides\t6 )", 6],
		["(Slide7)", null],
		["Slide 4)", null],
		["", null],
	];
	for (const [said, n] of lasts) it(`the last reference in ${JSON.stringify(said)} is ${n}`, () => assert.equal(lastSlideRef(said), n));
	it("and a reference that does close after a long run of spaces is still read", () => {
		const t0 = performance.now();
		assert.deepEqual(parseSlideRefs(`(Slide 4${spaces})`), [4]);
		assert.deepEqual(parseSlideRefs(`(Slide${spaces}4 and${spaces}6${spaces})`), [4, 6]);
		assert.equal(lastSlideRef(`(Slide${spaces}7)`), 7);
		assert.ok(performance.now() - t0 < 500);
	});
});

// ─── 3. the verdict line ─────────────────────────────────────────────────────

describe("the verdict line is read the ways tutors write it (v4.2.1, V-129)", () => {
	const cases: Array<[string, ReturnType<typeof verdictOf>]> = [
		// As it is told to write it, and the forms read before: unchanged.
		["Verdict: partly\nThe method is right.", { verdict: "partly", rest: "The method is right." }],
		["**Verdict: partly**\nNearly.", { verdict: "partly", rest: "Nearly." }],
		["verdict: Not yet\nThat is the generator's objective.", { verdict: "notyet", rest: "That is the generator's objective." }],
		// The four the stress test found unread.
		["**Verdict:** partly\nNearly.", { verdict: "partly", rest: "Nearly." }],
		["Verdict: partly right\nYou stopped before solving for D.", { verdict: "partly", rest: "You stopped before solving for D." }],
		["Verdict: Partly.\nYou stopped before solving for D.", { verdict: "partly", rest: "You stopped before solving for D." }],
		["Verdict: partly — you got the method but not the reason.", { verdict: "partly", rest: "you got the method but not the reason." }],
		// Their neighbours.
		["**Verdict:** right", { verdict: "right", rest: "" }],
		["**Verdict**: not yet\nLook again at the sign.", { verdict: "notyet", rest: "Look again at the sign." }],
		["Verdict: **right**\nYes.", { verdict: "right", rest: "Yes." }],
		["_Verdict:_ right!\nYes.", { verdict: "right", rest: "Yes." }],
		["Verdict: right.", { verdict: "right", rest: "" }],
		["Verdict: Right. You maximised pointwise.", { verdict: "right", rest: "You maximised pointwise." }],
		["Verdict: not yet. That is the generator's objective.", { verdict: "notyet", rest: "That is the generator's objective." }],
		["Verdict: partly right — the reason is missing.\n\nTry the next step.", { verdict: "partly", rest: "the reason is missing.\n\nTry the next step." }],
		["Verdict: partly—you got the method.", { verdict: "partly", rest: "you got the method." }],
		["Verdict: partly – you got the method.", { verdict: "partly", rest: "you got the method." }],
		["Verdict: partly - you got the method.", { verdict: "partly", rest: "you got the method." }],
		["Verdict: right, and well put.", { verdict: "right", rest: "and well put." }],
		["Verdict: partly: the reason is missing.", { verdict: "partly", rest: "the reason is missing." }],
		["Verdict : right\r\nYes.", { verdict: "right", rest: "Yes." }],
		["\n\n  Verdict: not  yet\nNo.", { verdict: "notyet", rest: "No." }],
		// Found by the review: the feedback's own opening mark is the feedback's, and is kept.
		["Verdict: partly. **What you got:** the method.", { verdict: "partly", rest: "**What you got:** the method." }],
		["Verdict: right — `argmax` is the word.", { verdict: "right", rest: "`argmax` is the word." }],
		["Verdict: partly — _almost_.", { verdict: "partly", rest: "_almost_." }],
		["Verdict: right.**Bold** start.", { verdict: "right", rest: "**Bold** start." }],
		// Marks that close the ones opened before the word go with the line.
		["**Verdict: partly.** What you got is the method.", { verdict: "partly", rest: "What you got is the method." }],
		["**Verdict: right.**\nYes.", { verdict: "right", rest: "Yes." }],
		["**Verdict: right.**", { verdict: "right", rest: "" }],
		// Underscores round the word, and a heading.
		["Verdict: _partly_ — you got the method.", { verdict: "partly", rest: "you got the method." }],
		["_Verdict: partly_ — you got the method.", { verdict: "partly", rest: "you got the method." }],
		["### Verdict: partly\nNearly.", { verdict: "partly", rest: "Nearly." }],
		["## **Verdict:** not yet. Look at the sign.", { verdict: "notyet", rest: "Look at the sign." }],
		// A new line is feedback, never part of the word.
		["Verdict: partly\nRight idea, wrong sign.", { verdict: "partly", rest: "Right idea, wrong sign." }],
		// Still not a mark.
		["Good work. Verdict: right", { verdict: null, rest: "Good work. Verdict: right" }],
		["Verdict: brilliant\nx", { verdict: null, rest: "Verdict: brilliant\nx" }],
		["Verdict: right-angled triangles have one.", { verdict: null, rest: "Verdict: right-angled triangles have one." }],
		["Verdict: right answer, wrong reason.", { verdict: null, rest: "Verdict: right answer, wrong reason." }],
		["Verdict: partly cloudy", { verdict: null, rest: "Verdict: partly cloudy" }],
		["Verdict: notyet", { verdict: null, rest: "Verdict: notyet" }],
		["Verdict: rightly so.", { verdict: null, rest: "Verdict: rightly so." }],
		["The verdict: right.", { verdict: null, rest: "The verdict: right." }],
		["Verdict right\nYes.", { verdict: null, rest: "Verdict right\nYes." }],
		["Verdict: right_hand side first.", { verdict: null, rest: "Verdict: right_hand side first." }],
		["Verdict: right2 is the answer.", { verdict: null, rest: "Verdict: right2 is the answer." }],
		["####### Verdict: right", { verdict: null, rest: "####### Verdict: right" }],
	];
	for (const [said, expected] of cases) it(JSON.stringify(said.slice(0, 44)), () => assert.deepEqual(verdictOf(said), expected));

	it("a long run of spaces does not slow it", () => {
		const t0 = performance.now();
		for (const said of [`Verdict:${" ".repeat(50_000)}`, `${" ".repeat(50_000)}Verdict: maybe`, `Verdict: partly${" ".repeat(50_000)}x`, `**${"*".repeat(50_000)}Verdict`, `#${" ".repeat(50_000)}x`, `Verdict: partly${"_ ".repeat(25_000)}x`]) assert.equal(verdictOf(said).verdict, null);
		assert.equal(verdictOf(`Verdict: partly.${"*".repeat(50_000)}x`).rest.length, 50_001);
		assert.ok(performance.now() - t0 < 500);
	});
});

// ─── 4. the tutor answers a check with its next question, and no mark ────────

const call = (id: string, name: string, args: Record<string, unknown>) => ({ type: "toolCall" as const, id, name, arguments: args });
const result = (toolCallId: string, toolName: string, details: unknown): LhMessage =>
	({ id: `r_${toolCallId}`, role: "toolResult", toolCallId, toolName, content: [{ type: "text", text: "ok" }], details, isError: false, timestamp: 0 }) as unknown as LhMessage;
const explain = (id: string, over: Record<string, unknown> = {}) => call(id, "explain", { type: "check", nodeId: "best-response", question: `Why is ${id} a best response?`, correctAnswer: "No other strategy pays more against it.", ...over });
const wrote = (id: string, over: Record<string, unknown> = {}): LhMessage =>
	newAnswerResult(id, "explain", { kind: "explain", questionText: `Why is ${id} a best response?`, dontKnow: false, answers: [], text: "Because it pays the most.", committed: "No other strategy pays more against it.", answeredAt: "2026-12-02T10:00:00.000Z", ...over } as never);
const tree: PlanTree = {
	version: 1,
	nodes: [{ id: "best-response", title: "Best response" }, { id: "nash", title: "Nash equilibrium" }, { id: "mixed", title: "Mixed strategies" }],
	edges: [{ from: "best-response", to: "nash" }, { from: "nash", to: "mixed" }],
};
/** A Learn session in its teaching: the opening questions done, the plan agreed, one written check asked and answered. */
const taught = (): LhMessage[] => [
	newUserMessage("LEARN SESSION\nModule: GT\n…"),
	assistant([call("pd", "probe_done", { assessment: { strands: [{ strand: "Nash", assessment: "New to it." }] } }), text("Thanks. Building your plan.")]),
	result("pd", "probe_done", { ok: true }),
	newHandoffMessage("c1"),
	assistant([text("Here is the plan."), call("pi", "plan_init", { mermaid: "graph TD\n a-->b" })]),
	result("pi", "plan_init", { ok: true, tree }),
	assistant([text("Does that look right?")], "stop"),
	newUserMessage(LEARN_SAYS.planOk),
	assistant([text("A best response is the strategy that pays most against what the other player does (Slide 2)."), explain("e1")]),
	wrote("e1"),
];
const learnSession = (): CompanionSession => ({
	id: "s1", engine: "learnharness", chatId: "c1", budget: 0, answered: 0, createdAt: "2026-12-02T10:00:00.000Z", state: "active",
	spec: { kind: "learn", lectureId: "gt-w2-nash", mode: "question-first", budget: { questions: 0, minutes: 50 }, study: "learn", learn: { scope: "lecture", minutes: 50 } },
	sittingFrom: "2026-12-02T10:00:00.000Z",
});
const viewOf = (messages: LhMessage[], over: { running?: boolean; holdQuestion?: boolean } = {}) =>
	mapLearnView({ messages, running: over.running ?? false, session: learnSession(), lecture: { id: "gt-w2-nash", title: "Nash equilibrium", module: "GT" }, tree, now: new Date("2026-12-02T10:10:00.000Z"), ...(over.holdQuestion ? { holdQuestion: true } : {}) });
const firstOf = (messages: LhMessage[]) => learnSteps(messages).at(-1)![0]!;

describe("the tutor answers a written check with its next question, and no mark (v4.2.1, V-130)", () => {
	const skipped = () => [...taught(), assistant([explain("e2")])];

	it("the fault: nothing was owed, so the mark was never asked for", () => {
		const msgs = skipped();
		assert.equal(tutorOwesNextStep(msgs), false, "it asked its next question itself");
		assert.equal(unmarkedCheck(msgs), true);
		const first = firstOf(msgs);
		assert.equal(first.type === "answered" ? first.verdict : "none", undefined);
		assert.deepEqual(writtenMarks(msgs), [], "and the answer never reached the student's record");
	});

	const cases: Array<[string, () => LhMessage[], boolean]> = [
		["next question, no words at all", skipped, true],
		["next question after words that are not a mark", () => [...taught(), assistant([text("Good. Now the next idea."), explain("e2")])], true],
		["next question as a choice of options", () => [...taught(), assistant([call("q2", "quiz", { type: "check", nodeId: "nash", question: "Which?", options: [{ label: "A", value: "a" }, { label: "B", value: "b" }], explanation: "A.", correctAnswer: "a" })])], true],
		["an empty turn, then the next question", () => [...taught(), assistant([text("")], "stop"), newUserMessage(LEARN_SAYS.carryOn), assistant([explain("e2")])], true],
		["it marked, then asked", () => [...taught(), assistant([text("Verdict: partly\nYou gave the what, not the why."), explain("e2")])], false],
		["it marked in the looser way, then asked", () => [...taught(), assistant([text("**Verdict:** partly — you gave the what, not the why."), explain("e2")])], false],
		["it has not replied yet", taught, false],
		["it replied and stopped: the stop is what asks for the mark", () => [...taught(), assistant([text("Good.")], "stop")], false],
		["asked for the mark once already: the question is shown", () => [...skipped(), newUserMessage(LEARN_SAYS.markIt), assistant([explain("e3")])], false],
		["asked when it stopped, and it then asked without marking: not asked twice", () => [...taught(), assistant([text("")], "stop"), newUserMessage(LEARN_SAYS.markIt), assistant([explain("e2")])], false],
		["the answer was a guess before the teaching: never marked", () => [...taught().slice(0, -2), assistant([text("Guess first."), explain("p1", { type: "predict" })]), wrote("p1", { questionType: "predict" }), assistant([explain("e2")])], false],
		["the answer was \"I don't know\": already not yet", () => [...taught().slice(0, -1), wrote("e1", { dontKnow: true, text: undefined }), assistant([explain("e2")])], false],
		["the answer was a choice of options", () => {
			const base = taught().slice(0, -2);
			return [...base, assistant([text("Pick."), call("q1", "quiz", { type: "check", nodeId: "best-response", question: "Which?", options: [{ label: "A", value: "a" }, { label: "B", value: "b" }], explanation: "A.", correctAnswer: "a" })]),
				newAnswerResult("q1", "quiz", { kind: "quiz", questionText: "Which?", dontKnow: false, answers: [{ index: 1, label: "A" }], options: [{ index: 1, label: "A" }, { index: 2, label: "B" }], correctIndices: [1], correct: true, answeredAt: "2026-12-02T10:00:00.000Z" } as never), assistant([explain("e2")])];
		}, false],
		["two questions asked together, one answered: the other was not asked over a mark", () => [...taught().slice(0, -2), assistant([text("Two things."), explain("e1"), explain("e2")]), wrote("e1")], false],
	];
	for (const [name, build, expected] of cases) it(name, () => assert.equal(markSkipped(build()), expected));

	it("while the mark is asked for, the question is held back and the screen waits", () => {
		const msgs = skipped();
		const shown = viewOf(msgs);
		assert.equal(shown.learn?.phase, "teach");
		assert.equal(shown.status, "question");
		const held = viewOf(msgs, { holdQuestion: true });
		assert.equal(held.status, "thinking");
		assert.equal(held.question, undefined);
		assert.equal(held.canHint, false);
		assert.equal(held.learn!.step[0]!.type, "answered", "the student still sees what they wrote");
	});
	it("holding back changes nothing when no question is open", () => {
		const msgs = [...taught(), assistant([text("Good.")], "stop")];
		assert.deepEqual(viewOf(msgs, { holdQuestion: true }), viewOf(msgs));
	});

	it("after LockedIn's line the tutor marks and asks again: the answer is marked, recorded, and the question shown", () => {
		const msgs = [...skipped(), newUserMessage(LEARN_SAYS.markIt), assistant([text("Verdict: partly\nYou said what it is, not why nothing beats it."), explain("e2b")])];
		assert.equal(markSkipped(msgs), false);
		const step = learnSteps(msgs).at(-1)!;
		assert.equal(step[0]!.type === "answered" ? step[0]!.verdict : null, "partly");
		assert.deepEqual(step.filter((i) => i.type === "tutor" || i.type === "you").map((i) => (i.type === "tutor" || i.type === "you" ? i.text : "")), ["You said what it is, not why nothing beats it."], "neither LockedIn's line nor the verdict line is shown");
		assert.deepEqual(writtenMarks(msgs).map((m) => [m.questionId, m.verdict]), [["e1", "partly"]]);
		const v = viewOf(msgs);
		assert.equal(v.status, "question");
		assert.equal(v.question?.id, "e2b");
		assert.equal(v.answered, 1, "the question set aside is not counted as answered");
	});
});

// Found by the review: the question held back names the next idea, and the plan is read from the questions asked.
describe("a question held back for the mark does not move the plan (v4.2.1, V-130)", () => {
	const two: PlanTree = { version: 1, nodes: [{ id: "best-response", title: "Best response" }, { id: "nash", title: "Nash equilibrium" }], edges: [{ from: "best-response", to: "nash" }] };
	const on = (messages: LhMessage[], t: PlanTree = tree, holdQuestion = false) =>
		mapLearnView({ messages, running: false, session: learnSession(), lecture: { id: "gt-w2-nash", title: "Nash equilibrium", module: "GT" }, tree: t, now: new Date("2026-12-02T10:10:00.000Z"), ...(holdQuestion ? { holdQuestion } : {}) }).learn!;
	const states = (l: ReturnType<typeof on>) => l.plan!.nodes.map((n) => `${n.id}:${n.state}`).join(" ");
	const moved = () => [...taught(), assistant([text("Now Nash."), explain("e2", { nodeId: "nash" })])];

	it("shown, the next idea's question moves the plan on (as before)", () => {
		assert.equal(states(on(moved())), "best-response:done nash:current mixed:todo");
	});
	it("held back, it has not: the first idea is still the current one", () => {
		const l = on(moved(), tree, true);
		assert.equal(states(l), "best-response:current nash:todo mixed:todo");
		assert.equal(l.phase, "teach");
	});
	it("the tutor marks and goes back over the first idea: the second was never shown, and the plan is not finished", () => {
		const msgs = [...moved(), newUserMessage(LEARN_SAYS.markIt), assistant([text("Verdict: not yet\nLook at what the other player does."), explain("e1b")])];
		assert.equal(states(on(msgs, two)), "best-response:current nash:todo");
		assert.equal(on(msgs, two).finished, false);
		// Answered, with nothing asked on the second idea: still not finished, so Learn carries on.
		const after = [...msgs, wrote("e1b"), assistant([text("Verdict: right\nYes.")], "stop")];
		assert.equal(on(after, two).finished, false);
	});
	it("the tutor marks and asks the held question again: the second idea is the current one", () => {
		const msgs = [...moved(), newUserMessage(LEARN_SAYS.markIt), assistant([text("Verdict: right\nYes."), explain("e2b", { nodeId: "nash" })])];
		assert.equal(states(on(msgs)), "best-response:done nash:current mixed:todo");
	});
	it("the mark alone, with no question after it: the first idea is still the current one", () => {
		const msgs = [...moved(), newUserMessage(LEARN_SAYS.markIt), assistant([text("Verdict: right\nYes.")], "stop")];
		assert.equal(states(on(msgs)), "best-response:current nash:todo mixed:todo");
	});
	it("no reply to LockedIn's line was kept (the app was closed): the question is shown, and counts while it is", () => {
		// Run with the real tutor on 2 Dec: answered in this state, the record was accepted and the answer marked.
		const msgs = [...moved(), newUserMessage(LEARN_SAYS.markIt)];
		assert.equal(viewOf(msgs).status, "question");
		assert.equal(states(on(msgs)), "best-response:done nash:current mixed:todo");
		// While the reply is still being written it is not shown, and does not count.
		assert.equal(states(mapLearnView({ messages: msgs, running: true, session: learnSession(), lecture: { id: "gt-w2-nash", title: "Nash equilibrium", module: "GT" }, tree, now: new Date("2026-12-02T10:10:00.000Z") }).learn!), "best-response:current nash:todo mixed:todo");
	});
	it("a held question that was shown after all, and answered, counts", () => {
		const msgs = [...moved(), newUserMessage(LEARN_SAYS.markIt), wrote("e2")];
		assert.equal(states(on(msgs)), "best-response:done nash:current mixed:todo");
	});
	it("a line of the student's own over an open question changes nothing: that question counts, as before", () => {
		const msgs = [...moved(), newUserMessage("Wait, what is a strategy?"), assistant([text("A plan of action for a player.")], "stop")];
		assert.equal(states(on(msgs)), "best-response:done nash:current mixed:todo");
	});
	it("the mark asked for after a reply with no question (v3.1) holds nothing back", () => {
		const msgs = [...taught(), assistant([text("Good.")], "stop"), newUserMessage(LEARN_SAYS.markIt), assistant([text("Verdict: right\nYes."), explain("e2", { nodeId: "nash" })])];
		assert.equal(states(on(msgs)), "best-response:done nash:current mixed:todo");
	});
	it("the first question of the teaching held back does not send the session back to its plan", () => {
		// The answered check named no idea, so the held question is the only one that does.
		const msgs = [...taught().slice(0, -2), assistant([text("First."), explain("e1", { nodeId: undefined })]), wrote("e1"), assistant([explain("e2", { nodeId: "nash" })])];
		assert.equal(on(msgs, tree, true).phase, on(msgs).phase);
	});
});

/** The engine's port with no tutor behind it: it keeps what was sent, and the test writes the tutor's turns. */
class StandInPort implements LhPort {
	record: LhMessage[] = [];
	sent: ChatInput[] = [];
	nextSend: LhSendResult = { status: 200 };
	sendDelayMs = 0;
	createChat = () => "c1";
	messages = () => this.record;
	running = () => false;
	failure = () => undefined;
	async send(_chatId: string, input: ChatInput): Promise<LhSendResult> {
		this.sent.push(input);
		if (this.sendDelayMs) await new Promise((r) => setTimeout(r, this.sendDelayMs));
		if (this.nextSend.status !== 200) return this.nextSend;
		if (input.type === "text") this.record.push(newUserMessage(input.text));
		return { status: 200 };
	}
	askSide = async () => "";
	cost = () => 0;
	deleteChat = () => {};
	plan: PlanTree = tree;
	tree = () => this.plan;
	made = () => [];
	steer = async () => false;
}

describe("the engine asks for the skipped mark itself (v4.2.1, V-130)", () => {
	const lectureOf = { id: "gt-w2-nash", module: "GT", title: "Nash equilibrium", week: 2, order: 2, hasMaterials: true } as Lecture;
	const now = new Date("2026-12-02T10:10:00.000Z");
	const start = (record: LhMessage[]) => {
		const port = new StandInPort();
		port.record = record;
		return { port, engine: new LearnHarnessEngine(port) };
	};
	const skipped = () => [...taught(), assistant([explain("e2")])];

	it("the next question is held back, and LockedIn's line is sent once", async () => {
		const { port, engine } = start(skipped());
		const v = await engine.view(learnSession(), lectureOf, now);
		assert.deepEqual(port.sent, [{ type: "text", text: LEARN_SAYS.markIt }]);
		assert.deepEqual([v.status, v.question, v.teacherNudged], ["thinking", undefined, true]);
		// Looked at again before the tutor has replied: nothing more is sent.
		const again = await engine.view(learnSession(), lectureOf, now);
		assert.equal(port.sent.length, 1);
		assert.equal(again.teacherNudged, undefined);
	});
	it("the tutor marks and asks again: the mark is on the answer and the question is shown", async () => {
		const { port, engine } = start(skipped());
		await engine.view(learnSession(), lectureOf, now);
		port.record.push(assistant([text("Verdict: partly\nYou said what it is, not why nothing beats it."), explain("e2b")]));
		const v = await engine.view(learnSession(), lectureOf, now);
		assert.deepEqual([v.status, v.question?.id, port.sent.length], ["question", "e2b", 1]);
		const first = v.learn!.step[0]!;
		assert.equal(first.type === "answered" ? first.verdict : null, "partly");
		assert.deepEqual(v.learn!.marks?.map((m) => [m.questionId, m.verdict]), [["e1", "partly"]]);
	});
	it("a tutor that still does not mark is not asked a second time: its question is shown", async () => {
		const { port, engine } = start(skipped());
		await engine.view(learnSession(), lectureOf, now);
		port.record.push(assistant([text("Next."), explain("e3")]));
		const v = await engine.view(learnSession(), lectureOf, now);
		assert.deepEqual([v.status, v.question?.id, port.sent.length], ["question", "e3", 1]);
	});
	it("two looks at the screen at the same moment ask once", async () => {
		const { port, engine } = start(skipped());
		port.sendDelayMs = 20;
		const [a, b] = await Promise.all([engine.view(learnSession(), lectureOf, now), engine.view(learnSession(), lectureOf, now)]);
		assert.equal(port.sent.length, 1);
		assert.deepEqual([a.status, b.status], ["thinking", "thinking"]);
		assert.deepEqual([a.teacherNudged, b.teacherNudged].filter(Boolean), [true], "counted once");
	});
	it("when the line cannot be sent, the question is shown, as before", async () => {
		const { port, engine } = start(skipped());
		port.nextSend = { status: 502, error: "the tutor could not be reached" };
		const v = await engine.view(learnSession(), lectureOf, now);
		assert.deepEqual([v.status, v.question?.id], ["question", "e2"]);
	});
	// Seen with the real tutor on 2 Dec: a plan of one idea is finished the moment its check is answered, so "finished"
	// must not stand in the way. The last check of a session is the one a tutor is most likely to move on from.
	it("the last check of the plan is asked for its mark too", async () => {
		const { port, engine } = start(skipped());
		port.plan = { version: 1, nodes: [{ id: "best-response", title: "Best response" }], edges: [] };
		assert.equal(mapLearnView({ messages: port.record, running: false, session: learnSession(), lecture: lectureOf, tree: port.plan, now }).learn?.finished, true);
		const v = await engine.view(learnSession(), lectureOf, now);
		assert.deepEqual(port.sent, [{ type: "text", text: LEARN_SAYS.markIt }]);
		assert.equal(v.status, "thinking");
	});
	it("the last check answered with words and no mark: the mark is asked for, once", async () => {
		const { port, engine } = start([...taught(), assistant([text("Good, that is the idea.")], "stop")]);
		port.plan = { version: 1, nodes: [{ id: "best-response", title: "Best response" }], edges: [] };
		const v = await engine.view(learnSession(), lectureOf, now);
		assert.deepEqual(port.sent, [{ type: "text", text: LEARN_SAYS.markIt }]);
		assert.deepEqual([v.status, v.learn?.finished], ["thinking", true]);
		port.record.push(assistant([text("Verdict: right\nYes.")], "stop"));
		const after = await engine.view(learnSession(), lectureOf, now);
		assert.deepEqual([port.sent.length, after.status, after.learn?.step[0]?.type === "answered" ? after.learn.step[0].verdict : null], [1, "reply", "right"]);
		// And a tutor that still gives no mark is not asked again.
		port.record[port.record.length - 1] = assistant([text("As I said, good.")], "stop");
		await engine.view(learnSession(), lectureOf, now);
		assert.equal(port.sent.length, 1);
	});
	it("a finished plan is still never asked to carry on", async () => {
		const { port, engine } = start([...taught(), assistant([text("Verdict: right\nYes. That is everything.")], "stop")]);
		port.plan = { version: 1, nodes: [{ id: "best-response", title: "Best response" }], edges: [] };
		const v = await engine.view(learnSession(), lectureOf, now);
		assert.deepEqual([port.sent.length, v.status, v.learn?.finished], [0, "reply", true]);
	});
	const untouched: Array<[string, () => LhMessage[], Partial<CompanionSession>]> = [
		["the check was marked", () => [...taught(), assistant([text("Verdict: right\nYes."), explain("e2")])], {}],
		["the check was marked in the looser way", () => [...taught(), assistant([text("**Verdict:** right. Yes."), explain("e2")])], {}],
		["the session was stopped", skipped, { state: "stopped" }],
		["a first question, with nothing answered before it", () => taught().slice(0, -1), {}],
	];
	for (const [name, record, over] of untouched) {
		it(`nothing is sent when ${name}`, async () => {
			const { port, engine } = start(record());
			const v = await engine.view({ ...learnSession(), ...over }, lectureOf, now);
			assert.equal(port.sent.length, 0);
			assert.equal(v.status, "question");
		});
	}
});

// ─── 5. more files than a session takes ──────────────────────────────────────

describe("more files than a session takes are said once (v4.2.1)", () => {
	const full = ATTACH_COPY.tooMany;
	const cases: Array<[string, { name: string; error: string }[], number, string | null]> = [
		["everything went in", [], 0, null],
		// Jiven, 2 Dec: twelve files chosen, "A session takes up to 5 files." seven times.
		["twelve chosen, seven over", [], 7, "A session takes up to 5 files. 7 were not added."],
		["one over", [], 1, "A session takes up to 5 files. 1 was not added."],
		["the server refused them itself: counted the same way", Array.from({ length: 7 }, (_, i) => ({ name: `f${i}.pdf`, error: full })), 0, "A session takes up to 5 files. 7 were not added."],
		["some refused by the server, some never sent", [{ name: "f.pdf", error: full }], 2, "A session takes up to 5 files. 3 were not added."],
		["another fault alone: the words it always had", [{ name: "b.docx", error: ATTACH_COPY.wrongKind("b.docx") }], 0, "Not added: b.docx: attach a PDF, text, a web page or a picture (PNG, JPG or WebP)"],
		["two other faults", [{ name: "a", error: "a is empty" }, { name: "b", error: ATTACH_COPY.tooBig("b") }], 0, "Not added: a is empty; b is too big to attach"],
		["the same fault from two files: once", [{ name: "a", error: "Couldn't reach LockedIn" }, { name: "b", error: "Couldn't reach LockedIn" }], 0, "Not added: Couldn't reach LockedIn"],
		["another fault, and the limit", [{ name: "b.docx", error: ATTACH_COPY.wrongKind("b.docx") }], 2, "Not added: b.docx: attach a PDF, text, a web page or a picture (PNG, JPG or WebP). A session takes up to 5 files. 2 were not added."],
	];
	for (const [name, failed, leftOut, expected] of cases) it(name, () => assert.equal(attachNote(failed, leftOut), expected));
	it("the number in the sentence is the rule's", () => assert.ok(full.includes(`${ATTACH_RULES.maxPerSession} files`)));
	it("the weekly cap is untouched by any of this", () => assert.equal(PLAN_RULES.maxBlocksPerWeek, 10));
});
