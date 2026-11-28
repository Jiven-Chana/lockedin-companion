/**
 * v4.0 (plan 8.2): what LockedIn's screens say about updates. The shell's
 * updater reports a state; Today shows one line only when an update needs
 * the student, and Me says what the updater is doing.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { UPDATE_COPY, UPDATE_RULES, hasUpdater, newerUpdateState, updateNotice, updateStatusLine, type UpdateState, type UpdateStatus } from "../src/core/companion/index.ts";

const read = (p: string) => fs.readFileSync(path.join(import.meta.dirname, "..", p), "utf-8");
const s = (status: UpdateStatus, version: string | null = null, revision = 1): UpdateState => ({ status, version, revision });

describe("the line on Today", () => {
	const quiet: UpdateStatus[] = ["idle", "checking", "downloading", "up-to-date", "error", "disabled"];
	for (const status of quiet) it(`${status}: nothing`, () => assert.equal(updateNotice(s(status, "4.0.1")), null));
	it("in a browser, where there is no shell: nothing", () => assert.equal(updateNotice(null), null));
	it("downloaded: the version is ready, and one button restarts into it", () => {
		assert.deepEqual(updateNotice(s("downloaded", "4.0.1")), { kind: "ready", text: "Version 4.0.1 is ready.", action: "Restart to update" });
	});
	it("downloaded with no version given still reads as a sentence", () => {
		assert.equal(updateNotice(s("downloaded"))!.text, "A new version is ready.");
	});
	it("blocked: the version is out, why it cannot install itself, and where to get it", () => {
		const n = updateNotice(s("blocked", "4.0.1"))!;
		assert.deepEqual([n.kind, n.action], ["blocked", "Open the download page"]);
		assert.match(n.text, /^Version 4\.0\.1 is out, but this copy of LockedIn can't update itself from where it is\. Drag LockedIn into your Applications folder/);
	});
	it("no notice shouts: no red, no 'overdue', no exclamation mark", () => {
		for (const text of [UPDATE_COPY.ready("4.0.1"), UPDATE_COPY.blocked("4.0.1"), UPDATE_COPY.error]) assert.doesNotMatch(text, /!|overdue|urgent|must/i);
	});
});

describe("what Me says under the version", () => {
	const cases: Array<[UpdateState | null, string | null]> = [
		[null, null],
		[s("idle"), null],
		[s("disabled"), null],
		[s("checking"), "Checking for updates…"],
		[s("downloading", "4.0.1"), "Downloading version 4.0.1…"],
		[s("downloading"), "Downloading an update…"],
		[s("up-to-date"), "You have the latest version."],
		[s("downloaded", "4.0.1"), "Version 4.0.1 is ready."],
		[s("error"), "Couldn't check for updates. Try again later."],
	];
	for (const [state, line] of cases) it(`${state?.status ?? "no shell"}${state?.version ? ` ${state.version}` : ""} → ${line ?? "nothing"}`, () => assert.equal(updateStatusLine(state), line));
	it("the Updates part is for the desktop app only", () => {
		assert.deepEqual([hasUpdater(null), hasUpdater(s("disabled")), hasUpdater(s("idle")), hasUpdater(s("up-to-date"))], [false, false, true, true]);
	});
});

describe("reports that cross", () => {
	it("a late reply never hides a newer event", () => {
		const newer = s("downloaded", "4.0.1", 5);
		assert.equal(newerUpdateState(newer, s("checking", null, 3)), newer);
		assert.equal(newerUpdateState(s("checking", null, 3), newer), newer);
		assert.equal(newerUpdateState(null, newer), newer);
	});
});

describe("the screens", () => {
	const src = read("components/lockedin/update.tsx");
	it("Today has the line, Me has the Updates part", () => {
		assert.ok(read("components/lockedin/screens/today.tsx").includes("<UpdateNotice />"));
		assert.ok(read("components/lockedin/screens/me.tsx").includes("<UpdatesSection />"));
	});
	it("one click: the button asks the shell to install, and nothing else does", () => {
		assert.equal(src.split("installUpdate").length - 1, 1);
		assert.match(src, /if \(kind === "ready"\) window\.lh\?\.installUpdate\?\.\(\);/);
	});
	it("a copy that cannot update itself is sent to the download page", () => {
		assert.match(src, /window\.open\(UPDATE_RULES\.downloadPage, "_blank", "noopener"\)/);
		assert.match(UPDATE_RULES.downloadPage, /^https:\/\/github\.com\/Jiven-Chana\/lockedin-companion\/releases\/latest$/);
	});
	it("the words are the policy's", () => {
		for (const key of ["title", "version", "check", "auto", "readyHint"]) assert.ok(src.includes(`UPDATE_COPY.${key}`), key);
	});
});
