/**
 * v4.0 (DECISIONS V-112). Jiven, 28 Nov: "have you stripped ALL mention of
 * learnharness in the UI experience? … when you sign into chatgpt it says
 * learnharness, or any other screens like that."
 *
 * LockedIn is built on the LearnHarness engine, and its files are full of
 * the name in comments, type names and the engine's own pages. This test is
 * about what a student sees or is shown about the app: nothing there says
 * "LearnHarness", except the credit the engine's licence requires.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");
const walk = (dir: string): string[] => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

/** Text a program shows or sends: what is inside quotes, back-ticks or between JSX tags, with comments taken out. */
function spoken(source: string): string[] {
	const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
	return [...code.matchAll(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`|>[^<>{}\n]+</g)].map((m) => m[0]);
}
const named = (text: string) => /learn\s?harness/i.test(text);

describe("no screen says LearnHarness", () => {
	it("LockedIn's own screens, wording and phone app: only the licence credit, and the facilitator's engine switch", () => {
		const files = [...walk("components/lockedin"), ...walk("app/(lockedin)"), ...walk("relay/web"), "src/core/companion/policy.ts"].filter((f) => /\.(tsx?|html|js|css)$/.test(f));
		const hits = files.flatMap((f) => spoken(read(f)).filter(named).map((text) => `${f}: ${text.slice(0, 90)}`));
		const allowed = (hit: string) =>
			// The credit AGPL-3.0 requires to stay visible (Me → Advanced).
			hit.includes("teaching engine is LearnHarness (AGPL-3.0)") ||
			// Not words on a screen: the engine's name as a value in the facilitator's tools, which the downloaded app does not have.
			/"learnharness"/.test(hit) || hit.startsWith("components/lockedin/screens/facilitator.tsx");
		assert.deepEqual(hits.filter((h) => !allowed(h)), []);
	});

	it("the desktop shell: nothing it shows, and nothing it tells ChatGPT about itself", () => {
		const hits = walk("electron").filter((f) => f.endsWith(".cjs")).flatMap((f) => spoken(read(f)).filter(named).map((text) => `${f}: ${text.slice(0, 90)}`));
		// Header names that only the app and its own server exchange; no person or outside service reads them.
		const wire = (hit: string) => /"x-learnharness-(desktop|subscriptions)"/.test(hit);
		assert.deepEqual(hits.filter((h) => !wire(h)), []);
	});

	it("ChatGPT's sign-in page is asked under the name LockedIn, and the tab afterwards says LockedIn", () => {
		const src = read("electron/chatgpt.cjs");
		assert.match(src, /agent_name_hint: "LockedIn"/);
		assert.match(src, /"Return to LockedIn to view the sign-in result\. You may close this tab\."/);
	});

	it("messages the server can send to a screen", () => {
		for (const f of ["src/server/companion/engines/learnharness.ts", "src/server/desktop-access.ts", "src/server/web-subscription-http.ts", "src/server/claude-code.ts", "src/agent/claude-code/launch.ts"]) {
			const hits = spoken(read(f)).filter(named).filter((t) => !/^"[^" ]*"$/.test(t) && !/^['"`]\.{0,2}\//.test(t));
			assert.deepEqual(hits, [], f);
		}
	});

	it("the tutor is not told the engine's name, so it cannot repeat it", () => {
		assert.match(read("src/agent/chatgpt-stream.ts"), /description: "LockedIn local learning tools"/);
		for (const f of ["src/agent/system-prompt.md", ...walk("companion/prompts"), ...walk("companion/seed/prompts"), ...walk("companion/seed/prompt-patches")]) assert.ok(!named(read(f)), f);
	});

	it("the installer and the About box: LockedIn's name, with the engine credited", () => {
		const yml = read("electron-builder.yml");
		assert.match(yml, /^copyright: "© 2026 LockedIn \(HCI Group 14, University of Birmingham\)\. Built on LearnHarness © Amos Blomqvist, AGPL-3\.0\."$/m);
		const live = yml.split("\n").filter((l) => !l.trim().startsWith("#") && !l.startsWith("copyright:")).join("\n");
		assert.doesNotMatch(live, /LearnHarness/);
	});

	it("the credit stays: the licence requires it", () => {
		assert.match(read("components/lockedin/screens/me.tsx"), /LockedIn&apos;s teaching engine is LearnHarness \(AGPL-3\.0\), included and modified\. See NOTICE\./);
		assert.match(read("NOTICE"), /LearnHarness/);
		assert.ok(fs.existsSync(path.join(ROOT, "LICENSE")));
	});
});
