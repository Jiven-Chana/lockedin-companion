/**
 * v4.0 Part 1 (plan 5.3; DECISIONS V-107). Jiven's trial of 28 Nov: "the
 * slides button too, 120 slides? each togglable? seems like bad design." A
 * lecture's Slides tab was one row to open for every page of the deck.
 *
 * It is now a viewer: one page, Previous and Next, the arrow keys, a box to
 * go to a page, and beside it the lecture's ideas, each a link to the pages
 * it is taught on. There is no list of every page.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { SLIDES_COPY, ideasOnPage, nearestSlide, pageRanges, pagesLabel, slidePosition, viewerIdeas } from "../src/core/companion/index.ts";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");

describe("an idea's pages, in words", () => {
	const cases: Array<[string, number[], string]> = [
		["one page", [48], "48"],
		["a run of pages is its two ends", [43, 44, 45, 46], "43–46"],
		["two pages next to each other are a run too", [57, 58], "57–58"],
		["pages apart are listed", [4, 9], "4, 9"],
		["runs and single pages together", [48, 57, 58, 59, 75], "48, 57–59, 75"],
		["given out of order, or twice", [59, 57, 58, 57], "57–59"],
		["none", [], ""],
	];
	for (const [name, pages, expected] of cases) it(name, () => assert.equal(pageRanges(pages), expected));

	const words: Array<[string, number[], boolean, string]> = [
		["a real PDF page", [48], true, "page 48"],
		["several", [43, 44, 45, 46], true, "pages 43–46"],
		["slide text, with no PDF", [3, 4], false, "slides 3–4"],
		["an idea with no page given says so", [], true, "no page given"],
	];
	for (const [name, pages, real, expected] of words) it(name, () => assert.equal(pagesLabel(pages, real), expected));
});

describe("go to a page", () => {
	const deck = [18, 19, 20, 21, 30, 31, 38];
	const cases: Array<[string, number[], number, number | null]> = [
		["a page the unit has", deck, 20, 20],
		["a page before its first goes to the first", deck, 1, 18],
		["a page after its last goes to the last", deck, 120, 38],
		["a page it skips goes to the nearest", deck, 24, 21],
		["and the nearest above when that is closer", deck, 28, 30],
		["half-way between two, the earlier", [10, 20], 15, 10],
		["not a number: nowhere", deck, Number.NaN, null],
		["a unit with no pages: nowhere", [], 3, null],
	];
	for (const [name, pages, wanted, expected] of cases) it(name, () => assert.equal(nearestSlide(pages, wanted), expected));

	it("Previous and Next walk the pages the unit has, and stop at each end", () => {
		const first = slidePosition(deck, 18);
		const mid = slidePosition(deck, 21);
		const last = slidePosition(deck, 38);
		assert.deepEqual([first.prev, first.next], [null, 19]);
		assert.deepEqual([mid.prev, mid.next], [20, 30]);
		assert.deepEqual([last.prev, last.next], [31, null]);
	});
});

describe("the lecture's ideas beside the page", () => {
	const nodes = [
		{ id: "perceptron", title: "Perceptron", slides: [48, 49, 50] },
		{ id: "neurons", title: "Biological neurons", slides: [43, 44, 45, 46] },
		{ id: "dot", title: "Dot products", slides: [57, 58, 59] },
		{ id: "loose", title: "Something the map does not place on a page", slides: [] },
		{ id: "other", title: "From another unit's pages", slides: [300] },
	];
	const edges = [{ from: "neurons", to: "perceptron" }, { from: "perceptron", to: "dot" }];
	const pages = Array.from({ length: 120 }, (_, i) => i + 1);

	it("are in the map's order: an idea after everything it builds on", () => {
		assert.deepEqual(viewerIdeas(nodes, edges, pages).map((i) => i.id), ["neurons", "perceptron", "dot", "loose", "other"]);
	});
	it("each jumps to the first of its pages that the unit has", () => {
		assert.deepEqual(viewerIdeas(nodes, edges, pages).map((i) => i.first), [43, 48, 57, null, null]);
	});
	it("each keeps only the pages the unit has", () => {
		assert.deepEqual(viewerIdeas(nodes, edges, pages).map((i) => i.pages.length), [4, 3, 3, 0, 0]);
	});
	it("the idea whose pages hold the page on screen is marked", () => {
		const ideas = viewerIdeas(nodes, edges, pages);
		assert.deepEqual(ideasOnPage(ideas, 49), ["perceptron"]);
		assert.deepEqual(ideasOnPage(ideas, 51), [], "a page no idea is on marks none");
		assert.deepEqual(ideasOnPage(ideas, null), []);
	});
	it("two ideas taught on one page are both marked", () => {
		const ideas = viewerIdeas([{ id: "a", title: "A", slides: [5, 6] }, { id: "b", title: "B", slides: [6] }], [], pages);
		assert.deepEqual(ideasOnPage(ideas, 6), ["a", "b"]);
	});
});

describe("the Slides tab is a viewer, not a list of every page", () => {
	const lecture = read("components/lockedin/screens/lecture.tsx");
	const viewer = read("components/lockedin/slides-viewer.tsx");
	it("the row to open for each page is gone", () => {
		assert.ok(!lecture.includes("SlideRow"));
		assert.ok(!/slides\.data\?\.slides \?\? \[\]\)\.map\(/.test(lecture), "the tab no longer draws one thing per page");
		assert.ok(lecture.includes("<SlidesViewer "));
	});
	it("one page at a time, as Learn's slide panel shows it", () => {
		assert.equal(viewer.split("<SlidePage ").length - 1, 1);
	});
	it("Previous, Next, the arrow keys and a box to go to a page", () => {
		assert.ok(viewer.includes("SLIDES_COPY.previous") && viewer.includes("SLIDES_COPY.next"));
		assert.ok(viewer.includes('"ArrowLeft"') && viewer.includes('"ArrowRight"'));
		assert.ok(viewer.includes("nearestSlide("), "a typed page goes to the nearest the unit has");
		assert.ok(/<input[^>]*inputMode="numeric"/.test(viewer));
	});
	it("the arrow keys leave a box you are typing in alone", () => {
		assert.match(viewer, /input, textarea, select/);
	});
	it("the ideas are links, and the one on screen says so to a screen reader", () => {
		assert.ok(viewer.includes("viewerIdeas(") && viewer.includes("ideasOnPage("));
		assert.ok(viewer.includes('aria-current={on ? "true" : undefined}'));
	});
	it("a slide link anywhere on the lecture's page opens the viewer at that page", () => {
		assert.ok(!/setOpenSlide\([^)]*\); setTab\("slides"\)/.test(lecture), "every link goes through the one way in");
		assert.ok((lecture.match(/openSlideAt/g) ?? []).length >= 5, "the map's panel, both explainer cards, and the ideas to revisit");
	});
	it("the words are the policy's", () => {
		assert.deepEqual([SLIDES_COPY.previous, SLIDES_COPY.next, SLIDES_COPY.ideas], ["Previous", "Next", "Ideas"]);
		assert.equal(SLIDES_COPY.goTo(true), "Go to page");
		assert.equal(SLIDES_COPY.goTo(false), "Go to slide");
	});
});
