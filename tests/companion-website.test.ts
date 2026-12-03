/**
 * v4.0 (plan 8.4): the download website. Jiven, 28 Nov: "we need to showcase
 * the features, have it be real interactive and in the theme of the app with
 * nice visualisations and straight forward to get to the download button for
 * whatever device you are on."
 *
 * Plain files in website/, built by website/build.mjs, which writes the
 * latest published release into the page. These tests cover what can be
 * checked without a browser: which download a visitor is offered, what the
 * build writes, that the colours are the app's, and that the page says what
 * it must. The demos themselves were pressed in a browser (VERSIONS.md).
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { LEARN_COPY, PHONE_LOOK_MARKS, phoneLookCss } from "../src/core/companion/index.ts";
import { SYSTEMS, downloadsFor, megabytes, pickSystem } from "../website/pick.js";
import { releaseForPage as releaseForPageRaw } from "../website/build.mjs";

type PageRelease = { version: string; date: string | null; notes: string[]; files: Record<string, { url: string; size: number }> };
const releaseForPage = releaseForPageRaw as (release: unknown) => PageRelease | null;

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");
const html = read("website/index.html");
const asset = (name: string, size = 1000) => ({ name, size, browser_download_url: `https://github.com/Jiven-Chana/lockedin-companion/releases/download/v4.0.0/${name}` });
const RELEASE = {
	tag_name: "v4.0.0", draft: false, published_at: "2026-12-01T10:00:00Z", html_url: "https://github.com/Jiven-Chana/lockedin-companion/releases/tag/v4.0.0",
	body: "- The first version you can download.\n- Updates with one click.\n\n<script>alert(1)</script>",
	assets: [asset("LockedIn-4.0.0-mac-arm64.dmg", 195_817_709), asset("LockedIn-4.0.0-mac-x64.dmg"), asset("LockedIn-4.0.0-x64-setup.exe"), asset("LockedIn-4.0.0-x86_64.AppImage"), asset("LockedIn-4.0.0-mac-arm64.zip"), asset("latest.yml")],
};

describe("which download a visitor is offered", () => {
	const cases: Array<[string, Parameters<typeof pickSystem>[0], string | null]> = [
		["a Mac, in Safari (it cannot say which chip): Apple Silicon", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15", platform: "MacIntel" }, "macArm"],
		["a Mac whose browser says it is an Intel one", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/150", platform: "macOS", architecture: "x86" }, "macIntel"],
		["a Mac whose browser says it is Apple Silicon", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/150", platform: "macOS", architecture: "arm" }, "macArm"],
		["Windows", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150", platform: "Win32" }, "windows"],
		["Linux", { userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/150", platform: "Linux x86_64" }, "linux"],
		["an iPhone: none, LockedIn is for a computer", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)", platform: "iPhone" }, null],
		["an Android phone: none (it says Linux too)", { userAgent: "Mozilla/5.0 (Linux; Android 16; Pixel 10)", platform: "Linux armv8l" }, null],
		["an iPad asking for the desktop site: none, though it says it is a Mac", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/26.0 Safari/605.1.15", platform: "MacIntel", touchPoints: 5 }, null],
		["a Chromebook: none", { userAgent: "Mozilla/5.0 (X11; CrOS x86_64 16000.0.0) Chrome/150", platform: "Linux x86_64" }, null],
		["nothing known: none", {}, null],
	];
	for (const [name, visitor, expected] of cases) it(name, () => assert.equal(pickSystem(visitor), expected));
	it("there are four downloads, named as the release workflow names them", () => {
		assert.deepEqual(SYSTEMS.map((s: { key: string; file(v: string): string }) => [s.key, s.file("4.0.0")]), [
			["macArm", "LockedIn-4.0.0-mac-arm64.dmg"], ["macIntel", "LockedIn-4.0.0-mac-x64.dmg"], ["windows", "LockedIn-4.0.0-x64-setup.exe"], ["linux", "LockedIn-4.0.0-x86_64.AppImage"],
		]);
		assert.equal(megabytes(195_817_709), "187 MB");
	});
});

describe("what the build writes into the page", () => {
	it("the four installers of the published release, and never the updater's own files", () => {
		const page = releaseForPage(RELEASE)!;
		assert.deepEqual(Object.keys(page.files), ["macArm", "macIntel", "windows", "linux"]);
		assert.equal(page.files.macArm!.url, "https://github.com/Jiven-Chana/lockedin-companion/releases/download/v4.0.0/LockedIn-4.0.0-mac-arm64.dmg");
		assert.deepEqual([page.version, page.date], ["4.0.0", "2026-12-01"]);
		assert.deepEqual(downloadsFor("4.0.0", [asset("LockedIn-4.0.0-mac-arm64.zip")]), {}, "a ZIP is the updater's, not a download");
	});
	it("a draft, or nothing published, is no release: the page says Coming soon", () => {
		assert.equal(releaseForPage({ ...RELEASE, draft: true }), null);
		assert.equal(releaseForPage(null), null);
		assert.equal(releaseForPage({ ...RELEASE, assets: [] }), null);
	});
	it("a release with one system missing still offers the others", () => {
		assert.deepEqual(Object.keys(releaseForPage({ ...RELEASE, assets: RELEASE.assets.filter((a) => !a.name.endsWith(".exe")) })!.files), ["macArm", "macIntel", "linux"]);
	});
	it("the built page holds the release, and nothing in a release's notes can break out of it", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lockedin-site-"));
		fs.writeFileSync(path.join(dir, "release.json"), JSON.stringify(RELEASE));
		const run = spawnSync(process.execPath, [path.join(ROOT, "website", "build.mjs"), "--out", path.join(dir, "out"), "--release", path.join(dir, "release.json")], { encoding: "utf8" });
		assert.equal(run.status, 0, run.stderr);
		const built = fs.readFileSync(path.join(dir, "out", "index.html"), "utf8");
		const slot = /<script type="application\/json" id="release">([\s\S]*?)<\/script>/.exec(built)![1]!;
		assert.equal(JSON.parse(slot).version, "4.0.0");
		assert.ok(!slot.includes("<"), "a < in the notes is escaped");
		for (const f of ["styles.css", "site.js", "pick.js", "icon.svg", ".nojekyll"]) assert.ok(fs.existsSync(path.join(dir, "out", f)), f);
		fs.rmSync(dir, { recursive: true, force: true });
	});
	it("the page as it sits in the repository has no release in it: only a build puts one there", () => {
		assert.match(html, /<script type="application\/json" id="release">null<\/script>/);
	});
});

describe("the site is in the app's own look", () => {
	it("its colours are the app's, written from the same source as the phone's", () => {
		const css = read("website/styles.css");
		const [start, end] = PHONE_LOOK_MARKS;
		assert.equal(css.slice(css.indexOf(start), css.indexOf(end) + end.length), phoneLookCss(), "run: npx tsx website/scripts/look.ts");
	});
	it("no colour of its own for the app's things: blocks, tags and buttons use the look's names", () => {
		const css = read("website/styles.css");
		const own = css.slice(css.indexOf(PHONE_LOOK_MARKS[1]));
		const hex = [...own.matchAll(/^([^{\n]+)\{[^}]*#[0-9A-Fa-f]{3,8}/gm)].map((m) => m[1]!.trim());
		// The drawings of the system's own messages (macOS, Windows) are in those systems' colours, not LockedIn's.
		assert.deepEqual(hex.filter((sel) => !sel.startsWith(".win")), []);
	});
	it("the logo is the app's three blocks", () => {
		assert.equal((html.match(/<rect class="mod-(tangerine|lime|rose)"/g) ?? []).length, 3);
		assert.equal(read("website/icon.svg"), read("build/icon-flat.svg"));
	});
});

describe("what the page must say and do", () => {
	it("the download comes first: it is the first section, and the bar and the foot both go to it", () => {
		assert.ok(html.indexOf('id="download"') < html.indexOf('id="try"'));
		assert.equal((html.match(/data-download-link/g) ?? []).length, 2);
		assert.match(html, /<a class="skip" href="#download">/);
	});
	it("five working pieces of the laptop app", () => {
		for (const id of ["map", "question", "loop", "week", "progress"]) assert.match(html, new RegExp(`<article class="demo[^"]*" id="${id}"`));
	});
	// Jiven, 28 Nov: "Probe predict learn check is the wording we want. The cycle isnt shown in the website too."
	it("the Learn loop is on the site in its four words, the same four the app's Learn bar shows", () => {
		assert.match(html, /<h3 id="loop-h">3\. Probe, Predict, Learn, Check<\/h3>/);
		for (const word of ["Probe", "Predict", "Learn", "Check"]) assert.match(html, new RegExp(`<li><b>${word}\\.</b>`));
		const { level, guess, learn, check } = LEARN_COPY.stages;
		assert.deepEqual([level, guess, learn, check], ["Probe", "Predict", "Learn", "Check"]);
		assert.ok(read("website/site.js").includes('const STAGES = ["Probe", "Predict", "Learn", "Check"];'));
	});
	// Jiven, 28 Nov: "you didnt put the phone features on there too. The whole point is we have a 2 part system between
	// phone and laptop. Getting started and 'Learning'."
	it("the two parts are said first, in his words: getting started on the phone, learning on the laptop", () => {
		assert.match(html, /Getting started <span class="quiet">· on your phone<\/span>/);
		assert.match(html, /Learning <span class="quiet">· on your laptop<\/span>/);
		assert.ok(html.indexOf('id="two"') < html.indexOf('id="phone"') && html.indexOf('id="phone"') < html.indexOf('id="laptop"'), "the two parts, then the phone, then the laptop");
		assert.match(html, /<h2 id="phone-h">Getting started<\/h2>/);
		assert.match(html, /<h2 id="try-h">Learning<\/h2>/);
	});
	it("a phone you can tap, for its three moments", () => {
		for (const moment of ["lecture", "block", "practise"]) assert.match(html, new RegExp(`data-phone="${moment}"`));
		assert.match(html, /data-phone-screen/);
	});
	it("the phone on the site says what the phone app says, word for word", () => {
		const site = read("website/site.js");
		const phone = read("relay/web/app.js");
		for (const words of ["Keep going here", "Save the rest for later", "Take the first step", "Not now", "Put your phone face down.", "Open on my laptop", "End block", "When suits you better?", "Pick for me: next free gap", "LockedIn will notify you then, and not before.", "You tell us. We never track your location.", "Five questions, any time.", "Nothing is lost: the session waits on your laptop.", "It's waiting on your laptop."]) {
			assert.ok(site.includes(words), `the site lost: ${words}`);
			assert.ok(phone.includes(words), `the phone app no longer says: ${words}`);
		}
	});
	it("pairing the phone is one of the steps to get started", () => {
		assert.match(html, /<h3>Pair your phone<\/h3>/);
		assert.match(html, /Four things, about five minutes/);
	});
	it("it does not promise what the app does not do: answers go from the phone to the laptop, not back", () => {
		assert.doesNotMatch(html, /the other way round/);
	});
	it("how to install on each system, with the step the unsigned app needs", () => {
		assert.match(html, /Open Anyway/);
		assert.match(html, /More info<\/b>, then <b>Run anyway/);
		assert.match(html, /chmod \+x LockedIn-\*\.AppImage/);
	});
	it("what stays on the laptop and what leaves it: ChatGPT, the relay, Deepgram", () => {
		for (const word of ["Stays on your laptop", "Goes to ChatGPT", "relay", "Deepgram", "your location"]) assert.ok(html.includes(word), word);
	});
	it("the source and the licence, which AGPL-3.0 requires the site to offer", () => {
		assert.match(html, /GNU Affero General Public License, version 3/);
		assert.match(html, /href="https:\/\/github\.com\/Jiven-Chana\/lockedin-companion"/);
		assert.match(html, /LearnHarness by Amos Blomqvist/);
	});
	it("who made it", () => assert.match(html, /HCI Group 14 at the University of Birmingham/));
	it("nothing punitive, in the page's own words: no streak to keep, no overdue, no red", () => {
		const words = html.replace(/<[^>]+>/g, " ");
		assert.doesNotMatch(words, /don't break|keep your streak|you're behind|falling behind/i);
		assert.doesNotMatch(read("website/styles.css").slice(read("website/styles.css").indexOf(PHONE_LOOK_MARKS[1])), /\bred\b|#f00|#ff0000/i);
	});
	it("every link is to this page, this repository, or the fonts: the address can change later", () => {
		const hrefs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]!);
		const outside = hrefs.filter((h) => /^https?:/.test(h));
		// The hi-fi video survey (v4.2, while it is open): four clips from YouTube's privacy-enhanced address, and one Google Form.
		const survey = /^https:\/\/(www\.youtube-nocookie\.com\/embed\/[\w-]{6,20}\?|docs\.google\.com\/forms\/|forms\.gle\/)/;
		for (const h of outside) assert.match(h, new RegExp(`^https:\\/\\/(github\\.com\\/Jiven-Chana\\/lockedin-companion|fonts\\.googleapis\\.com|fonts\\.gstatic\\.com)|${survey.source}`), h);
		for (const h of hrefs.filter((x) => !/^https?:/.test(x))) assert.ok(!h.startsWith("/"), `${h} must be relative`);
	});
	it("the survey section is finished before it is shown: four clips, one form, no placeholder left", () => {
		const section = /<section class="survey" id="feedback"[\s\S]*?<\/section>/.exec(html)?.[0];
		if (!section) return; // taken down after the survey closes
		assert.doesNotMatch(html, /REPLACE_/, "a clip id or the form's link is still a placeholder");
		const clips = [...section.matchAll(/<iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\/([\w-]{6,20})\?/g)].map((m) => m[1]);
		assert.equal(clips.length, 4);
		assert.equal(new Set(clips).size, 4, "four different clips");
		assert.match(section, /<a class="btn primary big" href="https:\/\/(docs\.google\.com\/forms\/|forms\.gle\/)[^"]+" target="_blank" rel="noopener">/);
		// Each clip says what it is to a screen reader, and the bar links to the section.
		assert.equal((section.match(/<iframe[^>]* title="Clip \d: [^"]+"/g) ?? []).length, 4);
		assert.match(html, /<a href="#feedback">Feedback<\/a>/);
		// Survey plan v1.1 (2 Dec): the form closes itself on Friday 4 December at 09:00, and the page says the same.
		assert.match(section, /Open until Friday 4 December, 09:00\./);
		assert.doesNotMatch(html, /Thursday 3 December/);
	});
	// Jiven, 2 Dec: "Next to downloads you can have 'see the source' and its a github logo ... someone whose interested
	// in the repo has to scroll all the way down to the bottom."
	it("the source code is one press from the top: a button beside the download, with GitHub's mark", () => {
		const row = /<div class="download-row">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
		assert.ok(row.indexOf("data-download-main") >= 0 && row.indexOf("data-download-main") < row.indexOf("data-source-button"), "the download first, the source beside it");
		assert.match(row, /<a class="btn big" href="https:\/\/github\.com\/Jiven-Chana\/lockedin-companion" data-source-button><svg class="mark-github" viewBox="0 0 16 16" aria-hidden="true" focusable="false">[\s\S]*<\/svg>See the source<\/a>/);
		assert.ok(html.indexOf("data-source-button") < html.indexOf('id="two"'), "above everything but the heading");
		// The mark takes the button's colour, so it follows the light and dark looks.
		assert.match(read("website/styles.css"), /\.mark-github \{[^}]*fill: currentColor/);
	});
	it("the page asks nothing of GitHub in the visitor's browser", () => {
		assert.doesNotMatch(read("website/site.js"), /fetch\(|XMLHttpRequest|api\.github\.com/);
	});
});

describe("the deploy workflow", () => {
	const wf = read(".github/workflows/website.yml");
	it("rebuilds on a change to the site and when a release is published, never on a draft", () => {
		assert.match(wf, /paths: \["website\/\*\*", "\.github\/workflows\/website\.yml"\]/);
		assert.match(wf, /release:\n\s+types: \[published\]/);
	});
	// The rebuild for v4.0.0 was refused: a release runs from its tag, and only main may deploy to Pages (29 Nov 2026).
	it("a published release starts the build again from main, and builds nothing from the tag", () => {
		assert.match(wf, /from-release:\n[\s\S]*if: github\.event_name == 'release'[\s\S]*actions: write[\s\S]*gh workflow run website\.yml --repo "\$GITHUB_REPOSITORY" --ref main/);
		assert.match(wf, /\n {2}build:\n {4}name: Build the site\n {4}if: github\.event_name != 'release'/);
		assert.match(wf, /\n {2}deploy:\n[\s\S]*needs: build/);
	});
	it("builds with the build script and deploys to Pages", () => {
		assert.match(wf, /node website\/build\.mjs --out _site/);
		assert.match(wf, /actions\/deploy-pages@/);
	});
	// The site's first deploy failed: one job uploaded the site and could not list it a moment later (28 Nov 2026).
	it("uploads in one job and deploys in the next, with a second try", () => {
		assert.match(wf, /\n {2}build:\n[\s\S]*upload-pages-artifact@[\s\S]*\n {2}deploy:\n[\s\S]*needs: build/);
		assert.equal(wf.split("\n  deploy:\n")[0]!.includes("actions/deploy-pages@"), false, "the build job does not deploy");
		assert.equal(wf.match(/uses: actions\/deploy-pages@/g)?.length, 2);
		assert.match(wf, /if: steps\.deployment\.outcome == 'failure'/);
	});
});
