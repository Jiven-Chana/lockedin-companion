/**
 * v4.1, pictures in Learn that show. Jiven, 29 Nov: "the visualisations and
 * the interactive diagrams we settled on do not show. When a user puts in a
 * prompt to visualise something the learn session cannot deploy the
 * visualisation, also it doesnt come up with A and C diagrams … in the
 * library, when you click on a block in a concept map a guess question pops
 * up."
 *
 * His decisions (30 Nov, V-115 to V-118): the tutor draws for each idea that
 * has parts, always with the gap; a picture asked for beside a question is
 * shown large in the lesson; a plotted picture takes the student's look; the
 * map's side panel shows the whole picture with no guess.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { LEARN_COPY, LOOK, MODULE_COLOURS, PICTURE_COPY, PICTURE_PALETTE, learnSteps, pictureInLook, pictureUsesLook, splitAnswerPictures, unmarkedCheck, writtenMarks } from "../src/core/companion/index.ts";
import { newAnswerResult, newUserMessage, type LhMessage } from "../src/core/native-messages.ts";
import { assistant, text } from "./helpers/companion-lh.ts";
import { Diagram } from "../components/lockedin/diagram.tsx";

const ROOT = path.join(import.meta.dirname, "..");
const prompt = (rel: string) => fs.readFileSync(path.join(ROOT, "companion", "seed", "prompts", rel), "utf-8");

describe("a plotted picture in the student's look (V-117)", () => {
	const svg = `<svg><rect fill="#FFFDF8"/><path stroke="#1f1b2d"/><path stroke="#4B4560"/><rect fill="#F1DFBC"/><path stroke="#FF9248"/><rect fill="#fff"/><text fill="#1F1B2D80">x</text></svg>`;

	it("the colours the tutor is told to ask for are the light look's own", () => {
		assert.deepEqual(PICTURE_PALETTE, { card: LOOK.light.card, ink: LOOK.light.text, quiet: LOOK.light.quiet, sand: LOOK.light.sand, accent: MODULE_COLOURS.tangerine });
		const method = prompt("teacher/05-method.md");
		for (const value of Object.values(PICTURE_PALETTE)) assert.ok(method.includes(value), `the tutor's instructions name ${value}`);
	});

	const cases: [string, Parameters<typeof pictureInLook>[1], Parameters<typeof pictureInLook>[2], string[], string[]][] = [
		["light, a tangerine module: nothing to change", "light", "tangerine", ["#FFFDF8", "#1f1b2d", "#4B4560", "#F1DFBC", "#FF9248"], []],
		["light, a sky module: only the accent", "light", "sky", ["#FFFDF8", "#1f1b2d", MODULE_COLOURS.sky], ["#FF9248"]],
		["dark: the card, the ink, the faint lines and the soft fill", "dark", "tangerine", [LOOK.dark.card, LOOK.dark.text, LOOK.dark.quiet, LOOK.dark.sand, "#FF9248"], ["#FFFDF8", "#1f1b2d", "#4B4560", "#F1DFBC"]],
		["high contrast, a rose module", "contrast", "rose", [LOOK.contrast.card, LOOK.contrast.text, MODULE_COLOURS.rose], ["#FFFDF8", "#FF9248"]],
	];
	for (const [name, mode, accent, has, hasNot] of cases)
		it(name, () => {
			const out = pictureInLook(svg, mode, accent);
			for (const h of has) assert.ok(out.includes(h), `has ${h}`);
			for (const h of hasNot) assert.ok(!out.includes(h), `no longer has ${h}`);
		});

	it("a colour that is not one of the five is left as it was made", () => {
		const out = pictureInLook(svg, "dark", "sky");
		assert.ok(out.includes(`fill="#fff"`), "a white the maker chose itself stays");
		assert.ok(out.includes("#1F1B2D80"), "a longer value that starts the same is not cut in two");
	});

	it("a picture that is not on the asked-for background is shown exactly as made", () => {
		const own = `<svg><rect fill="#fff"/><path stroke="#1F1B2D"/><path stroke="#FF9248"/></svg>`;
		assert.equal(pictureUsesLook(own), false);
		assert.equal(pictureInLook(own, "dark", "sky"), own, "dark lines are never turned light on its white ground");
		assert.equal(pictureUsesLook(svg), true);
	});

	it("with no module colour the accent stays", () => {
		assert.ok(pictureInLook(svg, "light", null).includes("#FF9248"));
	});
});

describe("a picture asked for beside a question is shown in the lesson (V-116)", () => {
	const picture = "graph TD\n  a[\"A\"] --> b[\"B\"]\n%% step a :: First :: A comes first.\n%% step b :: Then :: B follows.";
	const cases: [string, string, string, number][] = [
		["words only", "It means the pixels match.", "It means the pixels match.", 0],
		["a picture and a sentence", `\`\`\`mermaid\n${picture}\n\`\`\`\n\nCompare the pairs.`, "Compare the pairs.", 1],
		["a sentence, a picture, a sentence", `Here it is.\n\n\`\`\`mermaid\n${picture}\n\`\`\`\n\nCompare the pairs.`, "Here it is.\n\nCompare the pairs.", 1],
		["a picture alone", `\`\`\`mermaid\n${picture}\n\`\`\``, "", 1],
		["code is not a picture", "```python\nprint(1)\n```", "```python\nprint(1)\n```", 0],
	];
	for (const [name, text, words, pictures] of cases)
		it(name, () => {
			const r = splitAnswerPictures(text);
			assert.equal(r.words, words);
			assert.equal(r.pictures.length, pictures);
			if (pictures) assert.equal(r.pictures[0], picture);
		});

	it("the question card says where the picture is", () => {
		assert.equal(LEARN_COPY.asidePicture, "The picture is in the lesson.");
		assert.equal(LEARN_COPY.youAsked, "You asked");
	});
});

describe("what the tutor and the helper are told (V-115, V-116)", () => {
	it("the tutor draws for each idea that has parts, always with one gap, and keeps its own prediction", () => {
		const method = prompt("teacher/05-method.md");
		assert.match(method, /A picture for every idea that has parts\. This is a rule, not a choice\./);
		assert.match(method, /the teaching of an idea that has parts includes its picture/, "it is part of the loop, not a note beside it");
		assert.match(method, /A `visual` or a `demo` does not stand in for it/, "seen with Claude Sonnet: it used a demo and drew nothing");
		assert.match(method, /exactly one `%% gap` line/);
		assert.match(method, /as well as your `predict` question, never instead of it/);
		assert.match(method, /Only an idea that is one calculation, one definition or one fact gets no picture/);
	});

	it("the tutor makes what the helper promised", () => {
		assert.match(prompt("teacher/05-method.md"), /make it with `visual` or `demo` in your next turn/);
	});

	it("the helper draws with steps and no gap, and never promises what it cannot make", () => {
		const formatting = prompt("shared/40-formatting.md");
		assert.match(formatting, /## Asked beside an open question/);
		assert.match(formatting, /`%% step` lines and no `%% gap` line/);
		assert.match(formatting, /must not show the answer to the open question/);
		assert.match(formatting, /their tutor will make it as soon as they have answered/);
	});

	it("the gap on a picture is headed Predict, one of his four words (V-113)", () => {
		assert.equal(PICTURE_COPY.gapHead, "Predict");
	});
});

describe("the map's side panel: the whole picture, no guess (V-118)", () => {
	const source = `graph TD
  data["Training images"] --> density["Learn image density"]
  density --> sample["Draw a sample"]
  sample --> image["New image"]
%% step data :: Start :: The model sees training images.
%% step density, sample, image :: Then :: It learns a density and samples from it.
%% gap sample :: What turns a density into a generator? :: *Draw a sample => Sampling makes a new image. | Learn image density => That only scores images.`;

	it("as an explainer it starts with its guess", () => {
		const html = renderToStaticMarkup(createElement(Diagram, { source }));
		assert.match(html, /What turns a density into a generator\?/);
		assert.ok(!html.includes(">Draw a sample</b>"), "the block to guess is hidden");
	});

	it("still, every block is shown and nothing is asked", () => {
		const html = renderToStaticMarkup(createElement(Diagram, { source, still: true }));
		for (const label of ["Training images", "Learn image density", "Draw a sample", "New image"]) assert.ok(html.includes(label), `shows ${label}`);
		assert.ok(!html.includes("What turns a density"), "no guess");
		assert.ok(!html.includes(PICTURE_COPY.next), "no steps");
		assert.ok(!html.includes(PICTURE_COPY.gapHead), "no Predict header");
	});
});

describe("a mark that comes after the tutor has said something (seen with the real tutor, 30 Nov)", () => {
	// The helper had promised a plot; the tutor's next turn opened with "I'm making the plot" and a `visual` call,
	// and only then marked the answer. The line was shown as text and the answer was left unmarked.
	const call = (id: string, name: string, args: Record<string, unknown>) => ({ type: "toolCall" as const, id, name, arguments: args });
	const explain = call("e1", "explain", { type: "check", nodeId: "prior", question: "How do you make three new images?", correctAnswer: "Sample z three times and run G." });
	const answer: LhMessage = newAnswerResult("e1", "explain", { kind: "explain", questionText: "How do you make three new images?", dontKnow: false, answers: [], text: "Draw z, run G.", committed: "Sample z three times and run G.", questionType: "check", answeredAt: "2026-11-30T01:00:00.000Z" });
	const msgs: LhMessage[] = [
		newUserMessage("LEARN SESSION\nModule: NC\n…"),
		assistant([text("Now you try."), explain]),
		answer,
		assistant([text("I'm making the plot you asked for."), call("v1", "visual", { brief: "A standard normal." })]),
		assistant([text("Verdict: right\n\nYou drew a new z each time.")], "stop"),
	];

	it("the answer is marked and the line is not shown", () => {
		const step = learnSteps(msgs).at(-1)!;
		const first = step[0]!;
		assert.equal(first.type === "answered" ? first.verdict : null, "right");
		const said = step.filter((i) => i.type === "tutor").map((i) => (i.type === "tutor" ? i.text : ""));
		assert.deepEqual(said, ["I'm making the plot you asked for.", "You drew a new z each time."]);
	});

	it("it is on the record, and LockedIn does not ask for the mark again", () => {
		assert.deepEqual(writtenMarks(msgs).map((m) => m.verdict), ["right"]);
		assert.equal(unmarkedCheck(msgs), false);
	});
});
