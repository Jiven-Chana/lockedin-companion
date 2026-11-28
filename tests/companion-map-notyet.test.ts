/**
 * v4.0 Part 1 (plan 5.2; DECISIONS V-107). Jiven's trial of 28 Nov on a
 * fresh folder: "Concept maps have broken, they are just DAGs now." Nothing
 * had broken: on a fresh install every idea is "Not yet", and "Not yet" was
 * drawn as an empty dashed outline with no fill and no shadow, so the whole
 * map read as a bare graph. It had been so since v3.0, and was never seen
 * because every check used data that already had answers.
 *
 * An idea not started is now a block like any other: the card's fill, a
 * solid outline, the hard shadow, with its "Not yet" tag. Colour means
 * progress only.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");
const css = read("components/lockedin/lockedin.css");
const rules = css.split("\n").map((l) => l.trim()).filter((l) => l.includes("{") && !l.startsWith("/*"));
const rule = (selector: string) => rules.find((l) => l.startsWith(`${selector} {`));
const decl = (r: string | undefined) => (r ?? "").slice((r ?? "").indexOf("{"));

describe("an idea not started, on the concept map", () => {
	it("is a block like any other: the card's fill, a solid outline, the hard shadow", () => {
		const base = decl(rule(".li-idea"));
		assert.match(base, /border: var\(--li-edge-w\) solid var\(--li-on\)/);
		assert.match(base, /background: var\(--li-on-card\)/);
		assert.match(base, /box-shadow: 5px 5px 0 var\(--li-edge\)/);
	});
	it("nothing takes that away for 'Not yet': no dashes, no see-through fill, no missing shadow", () => {
		for (const r of rules.filter((l) => /\.li-idea\[data-s="notyet"\]/.test(l.slice(0, l.indexOf("{"))))) {
			assert.ok(!/dashed|dotted|transparent|box-shadow: none/.test(decl(r)), r.slice(0, 120));
		}
	});
	it("its tag is not dashed either, on the map, in the map's legend or on a unit in the Library", () => {
		for (const r of rules.filter((l) => /\.li-status\.notyet|notyet"\] \.li-status/.test(l.slice(0, l.indexOf("{"))))) {
			assert.ok(!/dashed|dotted|transparent/.test(decl(r)), r.slice(0, 120));
		}
		assert.match(decl(rule(".li-status")), /border: 2px solid var\(--li-edge\); background: var\(--li-card\)/);
	});
	it("it still says so in a shape and a word, never by colour alone", () => {
		const icons = read("components/lockedin/icons.tsx");
		assert.match(icons, /<span className="li-status notyet"><Icon\.dot \/>Not yet<\/span>/);
		assert.match(read("components/lockedin/concept-map.tsx"), /<StatusTag status=\{n\.status\} \/>/);
	});
});

describe("colour on the map means progress only", () => {
	const cases: Array<[string, RegExp]> = [
		["solid", /background: var\(--li-mint\)/],
		["shaky", /linear-gradient\(90deg, var\(--li-mint\)/],
		["revisit", /background: var\(--li-lilac\)/],
	];
	for (const [state, colour] of cases) it(`${state} keeps its colour`, () => assert.match(decl(rule(`.li-idea[data-s="${state}"]`)), colour));
	it("'Not yet' is given none", () => {
		// The map's blocks and the status tag only: Learn's plan has its own "Not yet" (what the opening check found), which is lilac on purpose (V-97).
		for (const r of rules.filter((l) => /\.li-(idea|status)\b[^{]*notyet/.test(l.slice(0, l.indexOf("{"))))) assert.ok(!/--li-(mint|lilac|mod)\b/.test(decl(r)), r.slice(0, 120));
	});
});
