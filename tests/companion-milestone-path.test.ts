/**
 * v4.2, the milestone path (V-120) and the phone's icon (V-126).
 *
 * H03, hi-fi test, 30 Nov: "thought the Milestones section could be more
 * gamified … an avatar or locations on a map for milestones reached."
 * The group's T20: "Gamification, streaks and points were considered and
 * dropped." V-35: "No levels, no streaks, no leaderboard."
 *
 * So the same fifteen milestones are drawn as stops along one route, and
 * nothing else changes: how one is earned, that it is kept, and that
 * nothing can be lost. The evidence is docs/companion/v4.2-research.md.
 *
 * Jiven, 1 Dec: "Phone app logo change needs to match the desktop logo."
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import os from "node:os";
import { LOOK, MILESTONES, MODULE_COLOURS, PROGRESS_COPY, milestonePath, milestoneSummary, milestoneToGo, phoneIconSvg } from "../src/core/companion/index.ts";
import { ManualClock } from "../src/server/companion/clock.ts";
import { CompanionContent } from "../src/server/companion/content.ts";
import { ScriptedEngine } from "../src/server/companion/engines/scripted.ts";
import { CompanionService } from "../src/server/companion/service.ts";
import { CompanionStore } from "../src/server/companion/store.ts";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");
const m = (id: string, earnedAt: string | null) => ({ id, title: `T-${id}`, how: `how-${id}`, earnedAt });
const ids = (path: { milestone: { id: string }; state: string }[]) => path.map((s) => `${s.milestone.id}:${s.state}`).join(" ");

describe("the path: the earned stops, then the next one, then the rest", () => {
	it("earned ones come first, in the order they were earned, not the order of the list", () => {
		const p = milestonePath([m("a", "2026-11-26T10:00:00.000Z"), m("b", null), m("c", "2026-11-24T09:00:00.000Z"), m("d", null), m("e", "2026-11-25T09:00:00.000Z")]);
		assert.equal(ids(p), "c:earned e:earned a:earned b:next d:ahead");
	});
	it("two earned at the same moment keep the list's order", () => {
		const t = "2026-11-24T10:00:00.000Z";
		assert.equal(ids(milestonePath([m("a", t), m("b", t), m("c", null)])), "a:earned b:earned c:next");
	});
	it("the next stop is the one the block names as next", () => {
		const list = [m("a", null), m("b", "2026-11-24T10:00:00.000Z"), m("c", null), m("d", null)];
		const p = milestonePath(list);
		assert.equal(p.find((s) => s.state === "next")?.milestone.id, milestoneSummary(list).next?.id);
		assert.equal(ids(p), "b:earned a:next c:ahead d:ahead");
	});
	it("nothing earned yet: the first is next and the route is all ahead", () => {
		assert.equal(ids(milestonePath([m("a", null), m("b", null), m("c", null)])), "a:next b:ahead c:ahead");
	});
	it("everything earned: no next, nothing ahead", () => {
		assert.equal(ids(milestonePath([m("a", "2026-11-24T10:00:00.000Z"), m("b", "2026-11-25T10:00:00.000Z")])), "a:earned b:earned");
	});
	it("none at all", () => {
		assert.deepEqual(milestonePath([]), []);
	});
	it("every milestone is on it exactly once, and none is changed", () => {
		const list = MILESTONES.map((x, i) => ({ ...x, earnedAt: i % 3 === 0 ? `2026-11-${10 + i}T10:00:00.000Z` : null }));
		const p = milestonePath(list);
		assert.equal(p.length, 15);
		assert.deepEqual([...p.map((s) => s.milestone.id)].sort(), [...MILESTONES.map((x) => x.id)].sort());
		assert.ok(p.every((s) => list.includes(s.milestone)), "the same rows, not copies with anything altered");
		assert.equal(p.filter((s) => s.state === "next").length, 1);
	});
	it("an earned stop is never shown as anything else (V-35: kept for good)", () => {
		const p = milestonePath(MILESTONES.map((x) => ({ ...x, earnedAt: "2026-11-24T10:00:00.000Z" })));
		assert.ok(p.every((s) => s.state === "earned"));
	});
});

describe("how many more, for the milestones that count ideas", () => {
	const cases: [string, string, number, number | null][] = [
		["10 ideas, 7 secured", "ideas-10", 7, 3],
		["10 ideas, 9 secured", "ideas-10", 9, 1],
		["25 ideas, 12 secured", "ideas-25", 12, 13],
		["50 ideas, 49 secured", "ideas-50", 49, 1],
		["the first idea is not counted down", "first-idea", 0, null],
		["a milestone that is not a count", "full-week", 3, null],
		["already there (it is about to be marked earned): nothing to say", "ideas-10", 10, null],
		["past it: nothing to say", "ideas-10", 14, null],
		["a count that makes no sense", "ideas-10", -2, null],
	];
	for (const [name, id, secured, want] of cases) it(name, () => assert.equal(milestoneToGo(id, secured), want));
	it("the thresholds are the ones the titles say", () => {
		for (const n of [10, 25, 50]) assert.equal(MILESTONES.find((x) => x.id === `ideas-${n}`)?.title, `${n} ideas secured`);
	});
});

describe("the words", () => {
	it("say what is next and how far, and never what is missing", () => {
		assert.equal(PROGRESS_COPY.toGo(3), "3 more ideas to go");
		assert.equal(PROGRESS_COPY.toGo(1), "1 more idea to go");
		assert.equal(PROGRESS_COPY.wholePath, "See the whole path");
		assert.equal(PROGRESS_COPY.pathLabel(7, 15, "10 ideas secured"), "Milestones: 7 of 15 reached. Next: 10 ideas secured.");
		assert.equal(PROGRESS_COPY.pathLabel(15, 15, null), "Milestones: 15 of 15 reached.");
		assert.equal(PROGRESS_COPY.pathStop.earned, "Reached");
		assert.equal(PROGRESS_COPY.pathStop.next, "Next");
		assert.equal(PROGRESS_COPY.pathStop.ahead, "Ahead");
	});
	it("no streaks, levels, points, or anything lost (T20, R-6, V-35)", () => {
		const all = [PROGRESS_COPY.toGo(3), PROGRESS_COPY.wholePath, PROGRESS_COPY.pathLabel(7, 15, "x"), ...Object.values(PROGRESS_COPY.pathStop)].join(" ");
		assert.doesNotMatch(all, /\b(streak|level|points?|XP|badge|lost|missed|behind|overdue|locked|fail)\b/i);
	});
});

describe("through the service: how many more is the milestone's own count", () => {
	it("a new student is 10, 25 and 50 ideas from those three, and no other milestone carries a count", async () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "companion-path-"));
		const store = new CompanionStore(dir);
		const content = new CompanionContent(store, path.join(ROOT, "companion", "content"));
		const clock = new ManualClock(new Date(2026, 10, 23, 7));
		const scripted = new ScriptedEngine((id) => content.scriptedSet(id));
		const svc = new CompanionService({ store, content, clock, clockControl: { set: (t) => clock.set(t), reset: () => undefined }, engines: { scripted, learnharness: scripted }, defaultEngine: "scripted" });
		await svc.onboardFlow({ calendar: { kind: "sample" } });
		const ms = svc.progress().milestones;
		assert.equal(ms.length, 15);
		assert.deepEqual(Object.fromEntries(ms.filter((x) => "toGo" in x).map((x) => [x.id, (x as { toGo?: number }).toGo])), { "ideas-10": 10, "ideas-25": 25, "ideas-50": 50 });
		assert.ok(ms.filter((x) => x.earnedAt).every((x) => !("toGo" in x)), "a milestone that is earned never says how many more");
		// The path is made of exactly these rows.
		assert.equal(milestonePath(ms).filter((s) => s.state === "next").length, 1);
	});
});

describe("the Progress screen", () => {
	const screen = read("components/lockedin/screens/progress.tsx");
	const css = read("components/lockedin/lockedin.css");
	it("the block draws the path, and reads to a screen reader as one sentence", () => {
		assert.match(screen, /milestonePath\(/);
		assert.match(screen, /className="li-path"[^>]*role="img"[^>]*aria-label=\{PROGRESS_COPY\.pathLabel\(/);
	});
	it("the side panel is the whole path, as a numbered list a screen reader can walk", () => {
		assert.match(screen, /<ol className="li-path-list"/);
		assert.match(screen, /PROGRESS_COPY\.wholePath/);
		assert.match(screen, /MILESTONE_GROUPS\[/, "each stop keeps its group as a tag");
	});
	it("the next stop says how many more when the server knows", () => {
		assert.match(screen, /PROGRESS_COPY\.toGo\(/);
	});
	it("the path is drawn in the look's own colours: mint for reached, never red", () => {
		const rules = css.split("\n").filter((l) => /\.li-path/.test(l)).join("\n");
		assert.ok(rules.length > 0);
		assert.match(rules, /var\(--li-mint\)/);
		assert.doesNotMatch(rules, /red|#f00|#e\d\d|--li-(rose|alert|warn)/i);
	});
	it("nothing moves, sounds or counts points: no animation on the path", () => {
		const rules = css.split("\n").filter((l) => /\.li-path/.test(l)).join("\n");
		assert.doesNotMatch(rules, /animation|transition|@keyframes/);
	});
	it("a page's height and type are still not pinned to fit it (v3.0.1's rule)", () => {
		const rules = css.split("\n").filter((l) => /\.li-path/.test(l)).join("\n");
		assert.doesNotMatch(rules, /overflow:\s*hidden|font-size|max-height/);
	});
});

describe("the phone's icon is the desktop's (V-126)", () => {
	const flat = read("build/icon-flat.svg");
	const phone = read("relay/web/icon.svg");
	it("is drawn from the one drawing: the three blocks in their colours, on the ink", () => {
		assert.equal(phone, phoneIconSvg(flat), "run: node scripts/make-icons.mjs");
		for (const colour of [LOOK.ink, MODULE_COLOURS.tangerine, MODULE_COLOURS.lime, MODULE_COLOURS.rose]) assert.ok(phone.toLowerCase().includes(colour.toLowerCase()), colour);
		assert.equal((phone.match(/<rect /g) ?? []).length, 4, "the ink square and three blocks");
	});
	it("the padlock on purple is gone", () => {
		assert.doesNotMatch(phone, /6d5fd3|<path|<circle/i);
	});
	it("fills its square, as a phone's home screen expects, with the blocks placed as on the desktop", () => {
		assert.match(phone, /viewBox="0 0 192 192"/);
		// The corner keeps the desktop's proportion: 186 of 824.
		assert.match(phone, /<rect width="192" height="192" rx="43\.34" fill="#1F1B2D"\/>/);
		// On the desktop drawing the ink square is 824 wide from 100; a block is 195 wide and the first starts at 291.
		const first = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(phone)!;
		assert.deepEqual(first.slice(1, 5).map(Number), [((291 - 100) / 824) * 192, ((291 - 100) / 824) * 192, (195 / 824) * 192, (195 / 824) * 192].map((n) => Math.round(n * 100) / 100));
	});
	it("the picture file the home screen and notifications use is 192 by 192 and shows the same picture as the drawing", () => {
		const png = fs.readFileSync(path.join(ROOT, "relay/web/icon-192.png"));
		assert.equal(png.subarray(1, 4).toString(), "PNG");
		assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [192, 192]);
		// Drawn again from the drawing and compared dot by dot with the committed file (read back through the same
		// renderer, as an image inside a drawing). The padlock, or a file not regenerated, fails here.
		const pixels = (svg: string) => new Resvg(svg, { fitTo: { mode: "width", value: 192 } }).render().pixels;
		const fromDrawing = pixels(phone);
		const fromFile = pixels(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 192 192"><image width="192" height="192" xlink:href="data:image/png;base64,${png.toString("base64")}"/></svg>`);
		assert.equal(fromFile.length, fromDrawing.length);
		let far = 0;
		for (let i = 0; i < fromDrawing.length; i++) if (Math.abs(fromDrawing[i]! - fromFile[i]!) > 12) far++;
		assert.ok(far < fromDrawing.length * 0.002, `${far} of ${fromDrawing.length} values differ: run node scripts/make-icons.mjs`);
		// And it is really the three blocks: the middle of each has its colour.
		const at = (x: number, y: number) => "#" + [0, 1, 2].map((c) => fromFile[(y * 192 + x) * 4 + c]!.toString(16).padStart(2, "0")).join("").toUpperCase();
		assert.deepEqual([at(67, 67), at(67, 125), at(125, 125), at(125, 67)], [MODULE_COLOURS.tangerine, MODULE_COLOURS.lime, MODULE_COLOURS.rose, LOOK.ink].map((c) => c.toUpperCase()));
	});
	it("the laptop app's tab icon, when it is opened in a browser, is the same picture (it was an older padlock mark)", () => {
		assert.equal(read("app/(lockedin)/icon.svg"), phone);
	});
	it("the phone app still names the same two files everywhere", () => {
		for (const f of ["relay/web/index.html", "relay/web/manifest.webmanifest", "relay/web/sw.js"]) {
			assert.match(read(f), /icon\.svg/, f);
			assert.match(read(f), /icon-192\.png/, f);
		}
	});
	it("the one script makes it with the desktop's icons", () => {
		assert.match(read("scripts/make-icons.mjs"), /relay\/web|"relay", "web"/);
	});
});
