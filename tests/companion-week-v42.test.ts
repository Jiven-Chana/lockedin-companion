/**
 * v4.2, the Week page (V-121, V-122) and the timetable link steps (V-123).
 *
 * Jiven, 1 Dec: "Plan my week button on the pages, we have 2 buttons but we
 * should only have one to go to the LLM conversation." Then: "the autofill
 * functionality is broken. It isnt clear."
 *
 * Pressed on a test server with the clock moved, the instant button said
 * nothing when it worked, "Your week only has room for 0 min. I've planned
 * that." on a Sunday night, and planned 8 h 20 of a 10 h target with no
 * word. It now always says what it did, with the next step.
 *
 * "when you click on a module you cant deselect that block": only clicking
 * the same block again closed its card, and the card's only ✕ removed the
 * block, with no way back.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
	CALENDAR_COPY,
	DEFAULT_PREFS,
	PLAN_COPY,
	PLAN_RULES,
	autofillSays,
	proposeWeek,
	type AutofillFacts,
	type PlanInput,
	type StudyBlock,
} from "../src/core/companion/index.ts";
import { ManualClock } from "../src/server/companion/clock.ts";
import { CompanionContent } from "../src/server/companion/content.ts";
import { ScriptedEngine } from "../src/server/companion/engines/scripted.ts";
import { CompanionError } from "../src/server/companion/errors.ts";
import { CompanionService } from "../src/server/companion/service.ts";
import { CompanionStore } from "../src/server/companion/store.ts";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");
const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m);
const block = (date: string, start: string, status: StudyBlock["status"] = "accepted", minutes = 50): StudyBlock => ({ id: `${date}-${start}`, date, start, minutes, status, source: "student" });
const base = (over: Partial<PlanInput> = {}): PlanInput => ({
	week: at(23, 7), now: at(23, 7), lectures: [], quietHours: DEFAULT_PREFS.quietHours, targetMinutes: 200, blockMinutes: 50,
	existing: [], lastWeek: [], focus: [], newId: (i) => `p${i}`, ...over,
});
const facts = (over: Partial<AutofillFacts> = {}): AutofillFacts => ({ added: 4, addedMinutes: 200, plannedMinutes: 200, targetMinutes: 200, limit: "none", anchored: 0, thisWeek: true, ...over });

describe("what Autofill says, always (V-121)", () => {
	const cases: [string, AutofillFacts, string, "keep-all" | "next-week" | null][] = [
		["it added blocks and the target is met", facts(), "Added 4 suggested blocks (3 h 20) in your free time. They are dashed until you keep them.", "keep-all"],
		["one block is one block", facts({ added: 1, addedMinutes: 50, plannedMinutes: 50, targetMinutes: 50 }), "Added 1 suggested block (50 min) in your free time. It is dashed until you keep it.", "keep-all"],
		["some sit where last week's kept blocks were: it says so", facts({ anchored: 2 }), "Added 4 suggested blocks (3 h 20), at the times you kept last week where I could. They are dashed until you keep them.", "keep-all"],
		["the week already has its target", facts({ added: 0, addedMinutes: 0 }), "Your week already has your 3 h 20. Nothing to add.", null],
		["more than its target, after the target was lowered", facts({ added: 0, addedMinutes: 0, plannedMinutes: 500, targetMinutes: 300 }), "Your week already has your 5 h. Nothing to add.", null],
		// Free time is what ran out: every free slot was used.
		["little free time is left", facts({ added: 2, addedMinutes: 100, plannedMinutes: 100, targetMinutes: 600, limit: "time" }), "Only 1 h 40 of free time is left this week, so I suggested that. The blocks are dashed until you keep them.", "next-week"],
		["Sunday night: none is left", facts({ added: 0, addedMinutes: 0, plannedMinutes: 0, targetMinutes: 600, limit: "time" }), "No free time left this week.", "next-week"],
		["none left, but some of the target is already kept", facts({ added: 0, addedMinutes: 0, plannedMinutes: 100, targetMinutes: 600, limit: "time" }), "No free time left this week.", "next-week"],
		["another week with little free time: no \"next week\" is offered from there", facts({ added: 1, addedMinutes: 50, plannedMinutes: 50, targetMinutes: 600, limit: "time", thisWeek: false }), "Only 50 min of free time is left that week, so I suggested that. The block is dashed until you keep it.", "keep-all"],
		["another week with no free time", facts({ added: 0, addedMinutes: 0, plannedMinutes: 0, targetMinutes: 600, limit: "time", thisWeek: false }), "No free time left that week.", null],
		// The cap of ten a week is what stopped it: next week would be the same, so it is not offered.
		["a 10 h target against the cap of 10 blocks a week", facts({ added: 10, addedMinutes: 500, plannedMinutes: 500, targetMinutes: 600, limit: "week" }), "Added 10 suggested blocks (8 h 20) in your free time. They are dashed until you keep them. LockedIn suggests at most 10 blocks a week, so this is 8 h 20 of your 10 h.", "keep-all"],
		["the weekly cap, with all ten already kept", facts({ added: 0, addedMinutes: 0, plannedMinutes: 500, targetMinutes: 600, limit: "week" }), "LockedIn suggests at most 10 blocks a week, so this is 8 h 20 of your 10 h. Nothing to add.", null],
		["short blocks: the weekly cap, not free time (found in review)", facts({ added: 10, addedMinutes: 250, plannedMinutes: 250, targetMinutes: 360, limit: "week" }), "Added 10 suggested blocks (4 h 10) in your free time. They are dashed until you keep them. LockedIn suggests at most 10 blocks a week, so this is 4 h 10 of your 6 h.", "keep-all"],
		// The cap of two a day is what stopped it: there is free time, and next week has more days.
		["late in the week: two a day is what stops it", facts({ added: 2, addedMinutes: 100, plannedMinutes: 100, targetMinutes: 600, limit: "day" }), "Added 2 suggested blocks (1 h 40) in your free time. They are dashed until you keep them. LockedIn suggests at most 2 blocks a day, so this is 1 h 40 of your 10 h.", "next-week"],
		["two a day, and the days left are full", facts({ added: 0, addedMinutes: 0, plannedMinutes: 100, targetMinutes: 600, limit: "day" }), "LockedIn suggests at most 2 blocks a day, so this is 1 h 40 of your 10 h. Nothing to add.", "next-week"],
		["two a day, in another week", facts({ added: 2, addedMinutes: 100, plannedMinutes: 100, targetMinutes: 600, limit: "day", thisWeek: false }), "Added 2 suggested blocks (1 h 40) in your free time. They are dashed until you keep them. LockedIn suggests at most 2 blocks a day, so this is 1 h 40 of your 10 h.", "keep-all"],
	];
	for (const [name, f, message, next] of cases) it(name, () => assert.deepEqual(autofillSays(f), { message, next }));

	it("it never says nothing, and never the old \"room for 0 min\"", () => {
		for (const [, f] of cases) {
			const s = autofillSays(f);
			assert.ok(s.message.length > 10);
			assert.doesNotMatch(s.message, /room for|I've planned that/);
		}
	});
	it("free time is blamed only when free time ran out", () => {
		for (const [, f] of cases) assert.equal(/free time is left|No free time/.test(autofillSays(f).message), f.limit === "time");
	});
	it("next week is offered only when it would help: not for the weekly cap, and not from another week", () => {
		for (const [, f] of cases) if (autofillSays(f).next === "next-week") assert.ok(f.thisWeek && (f.limit === "time" || f.limit === "day"));
	});
	it("no guilt in any of it (R-6)", () => {
		for (const [, f] of cases) assert.doesNotMatch(autofillSays(f).message, /\b(overdue|behind|streak|you haven't|missed)\b/i);
	});
});

describe("the planner reports what stopped it", () => {
	it("nothing: the target is met", () => {
		assert.equal(proposeWeek(base({ targetMinutes: 200 })).limit, "none");
		assert.equal(proposeWeek(base({ targetMinutes: 500 })).limit, "none");
		assert.equal(proposeWeek(base({ targetMinutes: 100, existing: [block("2026-11-24", "10:00"), block("2026-11-25", "10:00"), block("2026-11-26", "10:00")] })).limit, "none", "already more than the target");
	});
	it("the cap of ten a week, with room to spare", () => {
		const r = proposeWeek(base({ targetMinutes: 600 }));
		assert.equal(PLAN_RULES.maxBlocksPerWeek, 10);
		assert.deepEqual([r.proposals.length, r.limit, r.plannedMinutes, r.fits], [10, "week", 500, true]);
	});
	it("short blocks: the weekly cap even though the week's \"room\" is less than the target (found in review)", () => {
		// 25-minute blocks, 6 h: 15 wanted, 10 allowed. Two a day is 14 slots, so `fits` is false, and it is still the cap.
		const r = proposeWeek(base({ blockMinutes: 25, targetMinutes: 360 }));
		assert.deepEqual([r.proposals.length, r.limit, r.fits], [10, "week", false]);
		const forty = proposeWeek(base({ blockMinutes: 40, targetMinutes: 600 }));
		assert.deepEqual([forty.proposals.length, forty.limit], [10, "week"]);
	});
	it("ten already kept: the weekly cap, and nothing to add", () => {
		const kept = Array.from({ length: 10 }, (_, i) => block(`2026-11-${23 + Math.floor(i / 2)}`, i % 2 ? "15:00" : "10:00", "accepted", 25));
		const r = proposeWeek(base({ blockMinutes: 25, targetMinutes: 360, existing: kept }));
		assert.deepEqual([r.proposals.length, r.limit], [0, "week"]);
	});
	it("more than ten kept and the target met: nothing stopped it", () => {
		const kept = Array.from({ length: 12 }, (_, i) => block(`2026-11-${23 + Math.floor(i / 2)}`, i % 2 ? "15:00" : "10:00"));
		assert.equal(proposeWeek(base({ targetMinutes: 600, existing: kept })).limit, "none");
	});
	it("late in the week: two a day is what stops it, while the day has more free time", () => {
		// Saturday 21:30: only Sunday is left, and it is free all day.
		const r = proposeWeek(base({ now: at(28, 21, 30), targetMinutes: 600 }));
		assert.deepEqual([r.proposals.length, r.limit], [PLAN_RULES.maxBlocksPerDay, "day"]);
	});
	it("free time: every free slot was used, or there is none", () => {
		// Busy 08:00 to 22:00 every day but Saturday, and Saturday busy but for two hours: two slots, both used.
		const some = { energy: [], commitments: [{ label: "Work", weekdays: [1, 2, 3, 4, 5, 7], start: "08:00", end: "22:00" }, { label: "Shift", weekdays: [6], start: "10:10", end: "22:00" }] };
		const r = proposeWeek(base({ routine: some, targetMinutes: 600 }));
		assert.ok(r.proposals.length >= 1 && r.proposals.length <= 2);
		assert.equal(r.limit, "time");
		const none = { energy: [], commitments: [{ label: "Work", weekdays: [1, 2, 3, 4, 5, 6, 7], start: "08:00", end: "22:00" }] };
		assert.deepEqual([proposeWeek(base({ routine: none, targetMinutes: 600 })).proposals.length, proposeWeek(base({ routine: none, targetMinutes: 600 })).limit], [0, "time"]);
		// Sunday 21:30: the week is over.
		assert.deepEqual([proposeWeek(base({ now: at(29, 21, 30), targetMinutes: 600 })).proposals.length, proposeWeek(base({ now: at(29, 21, 30), targetMinutes: 600 })).limit], [0, "time"]);
	});
	it("counts the blocks that sit where last week's kept ones were", () => {
		const lastWeek = [block("2026-11-17", "14:00"), block("2026-11-19", "10:00", "started"), block("2026-11-20", "10:00", "proposed")];
		const r = proposeWeek(base({ lastWeek }));
		assert.equal(r.anchored, 2, "a block only suggested last week is not a time the student kept");
		assert.equal(proposeWeek(base()).anchored, 0);
	});
});

// ─── through the service ────────────────────────────────────────────────────

const CONTENT = path.join(ROOT, "companion", "content");
const routine = { energy: ["afternoon"], commitments: [], places: ["Library"], weeklyTargetMinutes: 200, preferredBlockMinutes: 50 };

async function setup(target = 200) {
	const monday = at(23, 7);
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "companion-week-v42-"));
	const store = new CompanionStore(dir);
	const content = new CompanionContent(store, CONTENT);
	const clock = new ManualClock(monday);
	const scripted = new ScriptedEngine((id) => content.scriptedSet(id));
	let n = 0;
	const svc = new CompanionService({ store, content, clock, clockControl: { set: (t) => clock.set(t), reset: () => clock.set(monday) }, engines: { scripted, learnharness: scripted }, defaultEngine: "scripted", newId: (p) => `${p}${++n}` });
	await svc.onboardFlow({ calendar: { kind: "sample" } });
	svc.saveRoutine({ routine: { ...routine, weeklyTargetMinutes: target }, source: "form" });
	return { svc, store, clock, events: () => store.events().map((e) => e.type) };
}

describe("Autofill through the service", () => {
	it("answers with what it did and the next step, every time", async () => {
		const { svc } = await setup();
		const first = svc.proposePlan({});
		assert.equal(first.autofill.added, 4);
		assert.equal(first.autofill.next, "keep-all");
		assert.match(first.message, /^Added 4 suggested blocks \(3 h 20\)/);
		assert.equal(first.message, first.autofill.message);
		// Pressed again: the same suggestions, and it still says so.
		assert.equal(svc.proposePlan({}).message, first.message);
	});
	it("after \"Keep all\" it says the week has its target", async () => {
		const { svc } = await setup();
		const week = svc.proposePlan({}).week;
		svc.acceptBlocks({ week });
		const again = svc.proposePlan({});
		assert.deepEqual([again.autofill.added, again.autofill.next], [0, null]);
		assert.equal(again.message, "Your week already has your 3 h 20. Nothing to add.");
	});
	it("on a Sunday night it says there is no free time left and offers next week, which then fills", async () => {
		const { svc, clock } = await setup(600);
		clock.set(at(29, 21, 30));
		const now = svc.proposePlan({});
		assert.equal(now.message, "No free time left this week.");
		assert.equal(now.autofill.next, "next-week");
		assert.equal(now.blocks.filter((b) => b.status === "proposed").length, 0);
		const next = svc.proposePlan({ week: "2026-11-30" });
		assert.equal(next.week, "2026-11-30");
		assert.equal(next.autofill.added, 10);
		assert.match(next.message, /^Added 10 suggested blocks \(8 h 20\)/);
		assert.match(next.message, /at most 10 blocks a week, so this is 8 h 20 of your 10 h\.$/);
		assert.equal(next.autofill.next, "keep-all", "next week is not \"this week\": nothing further is offered from there");
	});
	it("late on a Saturday it suggests what is left and offers next week", async () => {
		const { svc, clock } = await setup(600);
		clock.set(at(28, 21, 30));
		const r = svc.proposePlan({});
		// Sunday is free all day: it is two blocks a day that stops it, and the words say that, not "free time".
		assert.equal(r.autofill.added, 2);
		assert.equal(r.message, "Added 2 suggested blocks (1 h 40) in your free time. They are dashed until you keep them. LockedIn suggests at most 2 blocks a day, so this is 1 h 40 of your 10 h.");
		assert.equal(r.autofill.next, "next-week");
	});
	it("the log records what was said", async () => {
		const { svc, store } = await setup();
		svc.proposePlan({});
		const e = store.events().filter((x) => x.type === "plan_proposed").at(-1)!;
		assert.equal((e.data as { next: string }).next, "keep-all");
		assert.equal((e.data as { limit: string }).limit, "none");
	});
});

describe("setup's week step is not Autofill (found in review)", () => {
	it("says nothing when the week fits: its blocks are not dashed and there is no \"Keep all\" there", async () => {
		const { svc } = await setup();
		const view = svc.setupWeek({ energy: ["afternoon"], weeklyTargetMinutes: 300 });
		assert.ok(view.blocks.length >= 1);
		assert.equal(view.message, null);
		assert.equal(svc.setupWeek({ weeklyTargetMinutes: 200 }).message, null);
	});
	it("still says so, in its own words, when the week is too full for the total", async () => {
		const { svc, clock } = await setup();
		clock.set(at(28, 12));
		const view = svc.setupWeek({ weeklyTargetMinutes: 600 });
		assert.match(view.message ?? "", /^Your week only has room for .+\. I've planned that\.$/);
		assert.doesNotMatch(view.message ?? "", /dashed|Keep all|Autofill/);
	});
});

describe("Remove, and its one Undo (V-122)", () => {
	it("a removed block is put back as it was: where, when, what it studies, kept or only suggested", async () => {
		const { svc, events } = await setup();
		const week = svc.proposePlan({}).week;
		svc.acceptBlocks({ week });
		const [kept, other] = svc.plan().blocks;
		const accepts = () => events().filter((t) => t === "plan_accepted").length;
		const before = accepts();
		svc.updateBlock(kept!.id, { status: "removed" });
		assert.ok(!svc.plan().blocks.some((b) => b.id === kept!.id));
		const back = svc.restoreBlock(kept!.id, { status: "accepted" });
		assert.deepEqual([back.status, back.date, back.start, back.minutes, back.lectureId], ["accepted", kept!.date, kept!.start, kept!.minutes, kept!.lectureId]);
		assert.ok(svc.plan().blocks.some((b) => b.id === kept!.id));
		assert.equal(events().at(-1), "plan_remove_undone");
		assert.equal(accepts(), before, "putting it back is not counted as keeping a block");
		// A suggestion that was removed goes back as a suggestion.
		svc.updateBlock(other!.id, { status: "proposed" });
		svc.updateBlock(other!.id, { status: "removed" });
		assert.equal(svc.restoreBlock(other!.id, { status: "proposed" }).status, "proposed");
	});
	it("only a removed block can be put back, and only as kept or suggested", async () => {
		const { svc } = await setup();
		const week = svc.proposePlan({}).week;
		svc.acceptBlocks({ week });
		const b = svc.plan().blocks[0]!;
		assert.throws(() => svc.restoreBlock(b.id, { status: "accepted" }), (e) => e instanceof CompanionError && e.status === 409);
		svc.updateBlock(b.id, { status: "removed" });
		assert.throws(() => svc.restoreBlock(b.id, { status: "started" }), /accepted or proposed/);
		assert.throws(() => svc.restoreBlock("nope", { status: "accepted" }), (e) => e instanceof CompanionError && e.status === 404);
	});
	it("if something has taken its time since, it is not put on top of it", async () => {
		const { svc, store } = await setup();
		const week = svc.proposePlan({}).week;
		svc.acceptBlocks({ week });
		const b = svc.plan().blocks[0]!;
		svc.updateBlock(b.id, { status: "removed" });
		store.saveBlocks([...store.blocks(), { id: "in-its-place", date: b.date, start: b.start, minutes: b.minutes, status: "accepted", source: "student" }]);
		assert.throws(() => svc.restoreBlock(b.id, { status: "accepted" }), (e) => e instanceof CompanionError && e.code === "block_overlaps");
	});
	it("the words", () => {
		assert.equal(PLAN_COPY.removed("08:00"), "Removed the 08:00 block.");
		assert.equal(PLAN_COPY.removeUndone, "Put back.");
		assert.equal(PLAN_COPY.remove, "Remove");
		assert.equal(PLAN_COPY.close, "Close");
	});
});

describe("the Week screen", () => {
	const plan = read("components/lockedin/screens/plan.tsx");
	const grid = read("components/lockedin/week-grid.tsx");
	it("one \"Plan my week\", the primary button, opens the conversation", () => {
		assert.equal(PLAN_COPY.planMyWeek, "Plan my week");
		const links = plan.match(/<Link className="li-btn primary" href="\/app\/plan\/chat">\{PLAN_COPY\.planMyWeek\}/g) ?? [];
		assert.equal(links.length, 1);
		assert.doesNotMatch(plan, /Plan my week with me/);
		assert.doesNotMatch(plan, /"Plan my week"|>Plan my week</, "the name is said once, in policy.ts");
	});
	it("the instant button is \"Autofill my week\"", () => {
		assert.equal(PLAN_COPY.autofill.button, "Autofill my week");
		assert.equal(PLAN_COPY.autofill.nextWeek, "Autofill next week");
		assert.match(plan, /PLAN_COPY\.autofill\.button/);
		assert.match(plan, /PLAN_COPY\.autofill\.nextWeek/);
	});
	it("the block's card has a Close, and Remove is a word", () => {
		assert.match(plan, /\{PLAN_COPY\.close\}/);
		assert.match(plan, /\{PLAN_COPY\.remove\}/);
		assert.doesNotMatch(plan, />✕</, "a bare ✕ read as \"close\" and removed the block");
	});
	it("a click anywhere outside the card, or Escape, closes it", () => {
		assert.match(plan, /addEventListener\("pointerdown"/);
		assert.match(plan, /e\.key !== "Escape"\) return;/);
		assert.match(plan, /\.li-tt-options/);
		assert.match(plan, /\.li-tt-grab/, "a click on another block is that block's own: it selects it");
	});
	it("\"Autofill next week\" and \"Keep all\" act on the week Autofill answered for, not the one being looked at (found in review)", () => {
		assert.match(plan, /kind: "next-week"; from: string/);
		assert.match(plan, /kind: "keep-all"; week: string/);
		assert.match(plan, /autofill\(addDaysIso\(after\.from, 7\)\)/);
		assert.doesNotMatch(plan, /autofill\(addDaysIso\(p\.week, 7\)\)/);
	});
	it("looking at another week clears what was said about this one", () => {
		assert.match(plan, /function lookAt\(/);
		assert.doesNotMatch(plan, /onClick=\{\(\) => setWeek\(addDaysIso/);
	});
	it("Escape pressed on a block is the timetable's own (it cancels a move): the page does not also close the card", () => {
		assert.match(plan, /closest\("\.li-tt-grab"\)\) return;\s*\n\s*closeCard\(\)/);
	});
	it("Re-plan's Undo is shown beside Re-plan's own words only", () => {
		assert.match(plan, /p\?\.replan\.canUndo && \(!msg \|\| after\?\.kind === "replan"\)/);
	});
	it("the hint above the timetable says how to close it", () => {
		assert.equal(PLAN_COPY.dragHint, "Drag a study block to move it, or click it for its options. Click away to close.");
		assert.match(grid, /onSelect\(selected === b\.id \? null : b\.id\)/, "the same block again still closes it");
	});
	it("the names follow elsewhere", () => {
		assert.match(read("components/lockedin/screens/today.tsx"), /title: "Plan my week \(2 min\)"/);
		assert.match(read("components/lockedin/study-settings.tsx"), />Plan my week again</);
		assert.match(read("components/lockedin/screens/setup-chat.tsx"), /"Your routine" : "Plan my week"\}/);
		for (const f of ["components/lockedin/screens/today.tsx", "components/lockedin/study-settings.tsx", "components/lockedin/screens/setup-chat.tsx"]) assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\//g, ""), /Plan my week with me/, f);
	});
});

describe("\"Where do I find my link?\" (V-123)", () => {
	it("is eight numbered steps for myUoB, in Jiven's words", () => {
		assert.equal(CALENDAR_COPY.findLinkLabel, "Where do I find my link?");
		assert.equal(CALENDAR_COPY.university, "University of Birmingham");
		assert.deepEqual([...CALENDAR_COPY.steps], [
			"Go to the myUoB website and sign in.",
			"Open Calendar.",
			"Click any lecture.",
			"Click “Go to event”. A new tab opens.",
			"In the new tab, click “Connect calendar” at the top right, next to the Download button.",
			"Choose “Apple Calendar”, even if you use another calendar. Then click “Next”.",
			"Copy the link it shows.",
			"Paste it in the box above.",
		]);
	});
	it("does not send anyone to a Download button for the link, or describe what the link starts with", () => {
		const all = [...CALENDAR_COPY.steps, CALENDAR_COPY.other, CALENDAR_COPY.private].join(" ");
		assert.doesNotMatch(all, /→ Download|Not Download|starts with|https:\/\/|webcal/);
		assert.equal(CALENDAR_COPY.other, "Another university, Google or Outlook: use the calendar’s “secret iCal address” or “publish” link.");
		assert.equal(CALENDAR_COPY.private, "Keep it private: anyone with it can see your timetable.");
	});
	it("the screen draws them as a numbered list, shown open", () => {
		const welcome = read("components/lockedin/screens/welcome.tsx");
		assert.match(welcome, /<details open/);
		assert.match(welcome, /<ol[^>]*>\s*\{CALENDAR_COPY\.steps\.map/);
		assert.doesNotMatch(welcome, /CALENDAR_COPY\.findLink\b/);
		assert.match(welcome, /CALENDAR_COPY\.university/);
	});
});
