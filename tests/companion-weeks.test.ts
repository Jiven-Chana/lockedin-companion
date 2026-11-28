/**
 * v4.0 Part 1 (plan 5.1; DECISIONS V-107, V-108, V-109). Jiven's trial of 28
 * Nov on a fresh folder: "set the week button is fucked, why can i pick 20
 * weeks. The whole 'several weeks to one chapter and several materials for
 * one week' is fucked." A whole-module PDF left 15 units with no week, each
 * with its own dropdown of 20.
 *
 * A unit now holds a set of weeks, set for a whole module on one sheet of
 * tick boxes: units down, the term's weeks across. The sheet has 11 columns
 * and grows only when it has to. A unit whose name would repeat another's in
 * its module is given what tells it apart.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type { SlidePage } from "../src/core/companion/index.ts";
import { WEEK_COPY, WEEK_RULES, cleanWeeks, coversWeek, distinctTitle, gridWeeks, pacedUnits, unitWeeks, weeksLabel } from "../src/core/companion/index.ts";
import { ManualClock } from "../src/server/companion/clock.ts";
import { CompanionContent } from "../src/server/companion/content.ts";
import { ScriptedEngine } from "../src/server/companion/engines/scripted.ts";
import { CompanionService } from "../src/server/companion/service.ts";
import { CompanionStore } from "../src/server/companion/store.ts";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");
const enc = (s: string) => new TextEncoder().encode(s);
const FILL = " It explains the idea step by step, with a worked example and a short check.".repeat(4);
const pdf = (...titles: string[]) => new Uint8Array([0x25, 0x50, 0x44, 0x46, ...enc(titles.join("|"))]);
const pdfToPages = async (data: Uint8Array): Promise<SlidePage[]> => new TextDecoder().decode(data.slice(4)).split("|").map((t, i) => ({ number: i + 1, kind: "text" as const, markdown: `# ${t}\nBody of ${t}.${FILL}` }));

async function setup(modules = [{ code: "NC", name: "Neural Computation" }]) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "companion-weeks-"));
	const store = new CompanionStore(dir);
	const content = new CompanionContent(store, path.join(ROOT, "companion", "content"));
	const clock = new ManualClock(new Date(2026, 10, 23, 12));
	let n = 0;
	const svc = new CompanionService({
		store, content, clock,
		clockControl: { set: (t) => clock.set(t), reset: () => undefined },
		engines: { scripted: new ScriptedEngine((id) => content.scriptedSet(id)), learnharness: new ScriptedEngine((id) => content.scriptedSet(id)) },
		defaultEngine: "scripted",
		convertPdf: pdfToPages,
		promptsDir: path.join(ROOT, "companion", "prompts"),
		newId: (p) => `${p}${++n}`,
	});
	await svc.onboardFlow({ calendar: { kind: "none" }, modules });
	return { svc, store };
}

/** Add one file as one unit, the way setup's slides step does, and give back its id. */
async function add(svc: CompanionService, code: string, name: string, ...pages: string[]) {
	return (await svc.quickMaterials(code, [{ name, bytes: pdf(...pages) }])).units[0]!;
}

describe("the weeks a unit is taught in", () => {
	const cases: Array<[string, { week: number; weeks?: number[]; weekTo?: number }, number[]]> = [
		["no week", { week: 0 }, []],
		["one week", { week: 3 }, [3]],
		["a set", { week: 2, weeks: [2, 3] }, [2, 3]],
		["a set with a gap in it", { week: 2, weeks: [2, 5, 9] }, [2, 5, 9]],
		["a set is the truth when both are stored", { week: 4, weeks: [6, 7] }, [6, 7]],
		["a range stored by v3.1.1 is read as each of its weeks", { week: 7, weekTo: 9 }, [7, 8, 9]],
		["a v3.1.1 range of one week", { week: 7, weekTo: 7 }, [7]],
		["a v3.1.1 range on a unit with no week is no week", { week: 0, weekTo: 9 }, []],
		["an emptied set is no week", { week: 0, weeks: [] }, []],
	];
	for (const [name, unit, expected] of cases) it(name, () => assert.deepEqual(unitWeeks(unit), expected));

	it("a unit belongs to each of its weeks and to no other", () => {
		assert.deepEqual([1, 2, 3, 4, 5, 6].map((w) => coversWeek({ week: 2, weeks: [2, 5] }, w)), [false, true, false, false, true, false]);
		assert.deepEqual([6, 7, 8, 9, 10].map((w) => coversWeek({ week: 7, weekTo: 9 }, w)), [false, true, true, true, false]);
		assert.equal(coversWeek({ week: 0 }, 0), false, "a unit with no week belongs to none");
	});
});

describe("a unit's weeks in words", () => {
	const cases: Array<[number[], string]> = [
		[[], "Week not set"],
		[[3], "Week 3"],
		[[2, 3], "Weeks 2, 3"],
		[[2, 5, 9], "Weeks 2, 5, 9"],
	];
	for (const [weeks, label] of cases) it(`${JSON.stringify(weeks)} → ${label}`, () => assert.equal(weeksLabel(weeks), label));
	it("never 'Week 0'", () => assert.doesNotMatch(weeksLabel([]), /0/));
});

describe("what the sheet accepts as a row of ticks", () => {
	const cases: Array<[string, unknown, number[] | null]> = [
		["no ticks", [], []],
		["sorted, with repeats dropped", [3, 2, 3], [2, 3]],
		["weeks that are not next to each other", [9, 1], [1, 9]],
		["week 52 is the last", [52], [52]],
		["week 0 is not a week", [0], null],
		["nor is week 53", [53], null],
		["nor half a week", [1.5], null],
		["nor a word", ["3"], null],
		["nor anything that is not a list", 3, null],
		["nothing at all", undefined, null],
	];
	for (const [name, value, expected] of cases) it(name, () => assert.deepEqual(cleanWeeks(value), expected));
});

describe("how many weeks the sheet shows", () => {
	it("the term is 11 weeks", () => assert.equal(WEEK_RULES.termWeeks, 11));
	const cases: Array<[string, Parameters<typeof gridWeeks>[0], number]> = [
		["a fresh module: 11", { units: [], timetableWeeks: 0 }, 11],
		["never 20, and never the 6 a calendar feed that starts part-way through term counts", { units: [{ week: 1 }, { week: 0 }], timetableWeeks: 6 }, 11],
		["a timetable longer than 11 weeks is followed", { units: [], timetableWeeks: 14 }, 14],
		["a unit already in a later week is shown", { units: [{ week: 3 }, { week: 12, weeks: [12, 13] }], timetableWeeks: 6 }, 13],
		["a v3.1.1 range that runs past the term is shown to its end", { units: [{ week: 10, weekTo: 12 }], timetableWeeks: 0 }, 12],
		["'one more week' adds a column", { units: [], timetableWeeks: 0, extra: 1 }, 12],
		["and another", { units: [{ week: 13 }], timetableWeeks: 0, extra: 2 }, 15],
		["up to 52", { units: [], timetableWeeks: 0, extra: 60 }, 52],
		["a timetable that claims more than a year is still 52", { units: [], timetableWeeks: 80 }, 52],
	];
	for (const [name, input, expected] of cases) it(name, () => assert.equal(gridWeeks(input), expected));
});

describe("a unit's name tells it apart from the others in its module", () => {
	const cases: Array<[string, string, Parameters<typeof distinctTitle>[1], string]> = [
		["a name nothing else has is left alone", "Perceptrons", { taken: ["Neural Computation"], week: 3, file: "Week3.pdf" }, "Perceptrons"],
		["a repeated name takes its week", "Neural Computation", { taken: ["Neural Computation"], week: 3, file: "Week3 Edgbaston (2026-27).pdf" }, "Neural Computation, week 3"],
		["whatever the capitals or spaces", " neural  computation ", { taken: ["Neural Computation"], week: 3, file: "w3.pdf" }, "neural computation, week 3"],
		["with no week it takes the file's name", "3RC Computation", { taken: ["3RC Computation"], week: 0, file: "5NP.pdf" }, "3RC Computation, 5NP"],
		["the file's name without its ending or underscores", "3RC Computation", { taken: ["3RC Computation"], week: 0, file: "2_Turing_machines.pdf" }, "3RC Computation, 2 Turing machines"],
		["two files for one week: the week is taken too, so the file says which", "Neural Computation", { taken: ["Neural Computation", "Neural Computation, week 3"], week: 3, file: "Week3 part 2.pdf" }, "Neural Computation, Week3 part 2"],
		["a name that only says the module tells nothing apart", "Neural Computation", { taken: [], module: "Neural Computation", week: 1, file: "NC Week 1.pdf" }, "Neural Computation, week 1"],
		["nothing left to add: the name stays", "Notes", { taken: ["Notes", "Notes, notes"], week: 0, file: "notes.md" }, "Notes"],
	];
	for (const [name, title, input, expected] of cases) it(name, () => assert.equal(distinctTitle(title, input), expected));

	it("a long name keeps what was added and stays within the limit", () => {
		const long = "A".repeat(78);
		const out = distinctTitle(long, { taken: [long], week: 3, file: "x.pdf", max: 80 });
		assert.ok(out.length <= 80, String(out.length));
		assert.match(out, /, week 3$/);
	});

	it("six lectures uploaded one file at a time, as in setup, come out with six names", async () => {
		const { svc } = await setup();
		const files = ["NC Week 1 Edgbaston (2026-27).pdf", "Week2 Edgbaston (2026-27).pdf", "Week3 Edgbaston (2026-27).pdf", "Week 4 Edgbaston (2026-27).pdf", "Week5 Edgbaston (2026-27).pdf", "Week 9 Edgbaston 2026-27.pdf"];
		const titles: string[] = [];
		for (const f of files) titles.push((await add(svc, "NC", f, "Neural Computation", "Today")).title);
		assert.deepEqual(titles, [1, 2, 3, 4, 5, 9].map((w) => `Neural Computation, week ${w}`));
	});

	it("files with no week in their names take the file's name from the second on", async () => {
		const { svc } = await setup([{ code: "RAC", name: "Randomness and Computation" }]);
		const titles: string[] = [];
		for (const f of ["1LanguagesFSAs-2.pdf", "2TMs.pdf", "5NP.pdf"]) titles.push((await add(svc, "RAC", f, "3RC Computation", "Today")).title);
		assert.deepEqual(titles, ["3RC Computation", "3RC Computation, 2TMs", "3RC Computation, 5NP"]);
	});

	it("the list to check shows the names that will be saved", async () => {
		const { svc } = await setup();
		await add(svc, "NC", "Week 1.pdf", "Perceptrons", "Today");
		const r = await svc.proposeMaterials("NC", [{ name: "Week 2.pdf", bytes: pdf("Perceptrons", "More") }]);
		assert.equal(r.files[0]!.units[0]!.title, "Perceptrons, week 2");
	});

	it("a unit already saved keeps its name", async () => {
		const { svc } = await setup([{ code: "RAC", name: "Randomness and Computation" }]);
		const first = await add(svc, "RAC", "1Languages.pdf", "3RC Computation", "Today");
		await add(svc, "RAC", "2TMs.pdf", "3RC Computation", "Today");
		assert.equal(svc.course()[0]!.units.find((u) => u.id === first.id)!.title, "3RC Computation");
	});
});

describe("one sheet per module", () => {
	const three = async () => {
		const { svc, store } = await setup([{ code: "GT", name: "Game Theory" }, { code: "NC", name: "Neural Computation" }]);
		const a = await add(svc, "GT", "intro.pdf", "Introduction", "Players");
		const b = await add(svc, "GT", "lp.pdf", "Linear programming", "Duality");
		const c = await add(svc, "GT", "zero.pdf", "Zero-sum games", "Minimax");
		const other = await add(svc, "NC", "Week 2.pdf", "Perceptrons", "Weights");
		return { svc, store, a: a.id, b: b.id, c: c.id, other: other.id };
	};

	it("a row for each unit made from material, a column for each of 11 weeks, nothing ticked on a fresh module", async () => {
		const { svc, a, b, c } = await three();
		const sheet = svc.moduleWeeks("GT");
		assert.equal(sheet.columns, 11);
		assert.deepEqual(sheet.units.map((u) => [u.id, u.weeks]), [[a, []], [b, []], [c, []]]);
		assert.equal(sheet.name, "Game Theory");
	});

	it("one Save sets every row: several weeks for one unit, several units in one week", async () => {
		const { svc, a, b, c } = await three();
		const saved = svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [1] }, { id: b, weeks: [3, 2] }, { id: c, weeks: [3, 4] }] });
		assert.deepEqual(saved.units.map((u) => u.weeks), [[1], [2, 3], [3, 4]]);
		const units = svc.course().find((m) => m.code === "GT")!.units;
		assert.deepEqual(units.map((u) => [u.week, u.weeks]), [[1, [1]], [2, [2, 3]], [3, [3, 4]]], "week is the first of the set, for ordering");
		assert.deepEqual(units.filter((u) => coversWeek(u, 3)).map((u) => u.id), [b, c]);
	});

	it("unticking every week of a row puts the unit back to 'Week not set'", async () => {
		const { svc, a } = await three();
		svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [4, 5] }] });
		svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [] }] });
		const unit = svc.course().find((m) => m.code === "GT")!.units.find((u) => u.id === a)!;
		assert.deepEqual([unit.week, unitWeeks(unit)], [0, []]);
	});

	it("a row that is not sent is left as it was", async () => {
		const { svc, a, b, c } = await three();
		svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [1] }, { id: b, weeks: [2] }] });
		svc.setModuleWeeks("GT", { units: [{ id: b, weeks: [6] }] });
		assert.deepEqual(svc.moduleWeeks("GT").units.map((u) => [u.id, u.weeks]), [[a, [1]], [b, [6]], [c, []]], "in course order: by first week, units with no week last");
	});

	it("nothing is saved when any row is wrong", async () => {
		const { svc, a, b, other } = await three();
		assert.throws(() => svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [1] }, { id: b, weeks: [0] }] }), /1 to 52/);
		assert.throws(() => svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [1] }, { id: other, weeks: [2] }] }), /Game Theory/);
		assert.throws(() => svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [1] }, { id: "nope", weeks: [2] }] }), /Game Theory/);
		assert.throws(() => svc.setModuleWeeks("GT", { units: "all" }), /units/);
		assert.deepEqual(svc.moduleWeeks("GT").units.map((u) => u.weeks), [[], [], []]);
	});

	it("the columns run as far as a unit already goes, and no further", async () => {
		const { svc, a } = await three();
		svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [13] }] });
		assert.equal(svc.moduleWeeks("GT").columns, 13);
		svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [2] }] });
		assert.equal(svc.moduleWeeks("GT").columns, 11);
	});

	it("this week's column is known once the module's week is", async () => {
		const { svc } = await three();
		assert.equal(svc.moduleWeeks("GT").thisWeek, null);
		svc.setModuleWeek("GT", { week: 6 });
		assert.equal(svc.moduleWeeks("GT").thisWeek, 6);
	});

	it("a range stored by v3.1.1 opens as its weeks, and is not written again", async () => {
		const { svc, store, a, b } = await three();
		store.updateLecture(a, (l) => ({ ...l, week: 7, weekTo: 9 }));
		assert.deepEqual(svc.moduleWeeks("GT").units.find((u) => u.id === a)!.weeks, [7, 8, 9]);
		svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [7, 8, 9] }, { id: b, weeks: [1] }] });
		const stored = store.lectures().find((l) => l.id === a)!;
		assert.deepEqual([stored.week, stored.weeks, "weekTo" in stored], [7, [7, 8, 9], false]);
	});

	it("the older single-unit request still works and writes a set", async () => {
		const { svc, store, a } = await three();
		assert.deepEqual(svc.setUnitWeek(a, { week: 7, weekTo: 9 }).weeks, [7, 8, 9]);
		assert.deepEqual(svc.setUnitWeek(a, { week: 8 }).weeks, [8]);
		assert.deepEqual(svc.setUnitWeek(a, { weeks: [4, 2] }).weeks, [2, 4]);
		assert.equal("weekTo" in store.lectures().find((l) => l.id === a)!, false);
		assert.throws(() => svc.setUnitWeek(a, { week: 9, weekTo: 7 }), /last week/);
		assert.throws(() => svc.setUnitWeek(a, { week: 0 }), /1 to 52/);
	});

	it("each change is in the log, once per unit that changed", async () => {
		const { svc, store, a, b } = await three();
		svc.setModuleWeeks("GT", { units: [{ id: a, weeks: [1] }, { id: b, weeks: [] }] });
		const logged = store.events().filter((e) => e.type === "unit_week_set");
		assert.deepEqual(logged.map((e) => [e.data.lectureId, e.data.weeks]), [[a, [1]]]);
	});
});

describe("everything that asks 'is this unit in week n' uses the set", () => {
	it("the week plan keeps up with a unit taught over several weeks while any of them is current", () => {
		const modules = [{ code: "GT", weekOneStart: "2026-10-05" }];
		const now = new Date(2026, 10, 23, 12); // teaching week 8
		const unit = (id: string, week: number, weeks?: number[]) => ({ id, module: "GT", title: id, week, ...(weeks ? { weeks } : {}), order: 1, hasMaterials: true, status: "not-started" as const, revisit: 0 });
		const paced = pacedUnits({ modules, units: [unit("early", 2), unit("spans", 5, [5, 8]), unit("now", 8), unit("later", 10)], now, blocks: 5 });
		assert.deepEqual(paced.map((p) => p.lectureId), ["spans", "now"]);
	});

	it("Learn's 'this week' takes every unit ticked for the module's week", async () => {
		const { svc } = await setup([{ code: "GT", name: "Game Theory" }]);
		const a = await add(svc, "GT", "intro.pdf", "Introduction", "Players");
		const b = await add(svc, "GT", "lp.pdf", "Linear programming", "Duality");
		svc.setModuleWeek("GT", { week: 3 });
		svc.setModuleWeeks("GT", { units: [{ id: a.id, weeks: [1, 3] }, { id: b.id, weeks: [3, 4] }] });
		assert.deepEqual([...svc.learnSheet("GT").week!.lectureIds].sort(), [a.id, b.id].sort());
	});

	it("the tutor is told every week a unit is taught in", () => {
		const src = read("src/core/companion/learn.ts");
		assert.ok(src.includes("unitWeeks("), "Learn's list of units reads the set");
		assert.ok(!src.includes("weekTo"), "and no longer the v3.1.1 range");
	});
});

describe("the screens", () => {
	const files = ["components/lockedin/material-upload.tsx", "components/lockedin/screens/welcome.tsx", "components/lockedin/screens/library.tsx", "components/lockedin/screens/lecture.tsx", "components/lockedin/weeks-sheet.tsx"];
	it("no screen counts to 20 any more", () => {
		for (const f of files) assert.ok(!/length:\s*20\b/.test(read(f)), f);
		assert.ok(!fs.existsSync(path.join(ROOT, "components/lockedin/set-week.tsx")), "the per-unit control is gone");
	});
	it("the Library, a lecture's page and setup open the one sheet", () => {
		for (const f of ["components/lockedin/screens/library.tsx", "components/lockedin/screens/lecture.tsx", "components/lockedin/screens/welcome.tsx"]) {
			const src = read(f);
			assert.ok(src.includes("<WeeksSheet "), f);
			assert.ok(!src.includes("SetWeek"), `${f} still has the per-unit control`);
		}
	});
	it("the sheet is a table of tick boxes with one Save", () => {
		const src = read("components/lockedin/weeks-sheet.tsx");
		assert.ok(src.includes("<table"), "a table, so a screen reader says the unit and the week of each box");
		assert.ok(src.includes('type="checkbox"'));
		assert.equal(src.split("WEEK_COPY.save").length - 1, 1, "one Save");
		assert.ok(src.includes("WEEK_COPY.oneMore"));
	});
	it("an upload that leaves a unit with no week opens the sheet by itself", () => {
		assert.match(read("components/lockedin/screens/library.tsx"), /needsWeeks\(/);
		assert.match(read("components/lockedin/screens/welcome.tsx"), /needsWeeks\(/);
	});
	it("the words are the policy's", () => {
		assert.equal(WEEK_COPY.setWeeks, "Set weeks");
		assert.equal(WEEK_COPY.oneMore, "One more week");
		assert.equal(WEEK_COPY.notSet, "Week not set");
	});
});
