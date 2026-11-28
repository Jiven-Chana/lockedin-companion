/**
 * v4.0 Part 2: LockedIn as a desktop app (plan 6.2 to 6.4; DECISIONS V-105,
 * V-110). The rehearsal build of 28 Nov found the app still named after the
 * engine, its window impossible to drag, and the Mac's window buttons on the
 * logo. Jiven: "when you built the app you havent put the icon of the app as
 * lockedins logo."
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import { LOOK, MODULE_COLOURS } from "../src/core/companion/index.ts";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");
const yml = read("electron-builder.yml");
const pkg = JSON.parse(read("package.json")) as { version: string; desktopName: string; scripts: Record<string, string> };

describe("the app is LockedIn, not the engine it is built on", () => {
	it("its name, and so its data folder, is LockedIn", () => {
		assert.match(read("electron/main.cjs"), /^const PRODUCT_NAME = "LockedIn";$/m);
		assert.match(yml, /^productName: LockedIn$/m);
	});
	it("its id is com.lockedin.companion", () => {
		assert.match(yml, /^appId: com\.lockedin\.companion$/m);
	});
	it("nothing the packager reads still names the engine's app or its author's Apple team", () => {
		// The copyright line credits the engine, as its licence requires (V-112); nothing else may name it.
		const live = yml.split("\n").filter((l) => !l.trim().startsWith("#") && !l.startsWith("copyright:")).join("\n");
		assert.doesNotMatch(live, /LearnHarness|learnharness|amosblomqvist/);
		assert.doesNotMatch(JSON.stringify(pkg.scripts), /APPLE_TEAM_ID|APPLE_KEYCHAIN_PROFILE|JS6XN22HY6/);
		assert.equal(pkg.desktopName, "lockedin.desktop");
	});
	it("the microphone sentence macOS shows is LockedIn's", () => {
		assert.match(yml, /NSMicrophoneUsageDescription: "LockedIn uses the microphone only when you press Speak/);
	});
	it("updates are read from LockedIn's own releases", () => {
		assert.match(yml, /provider: github\n\s+owner: Jiven-Chana\n\s+repo: lockedin-companion\n\s+releaseType: draft/);
	});
	it("the server's refusal to anything but the app's own window names LockedIn", () => {
		assert.match(read("src/server/desktop-access.ts"), /requires the trusted LockedIn window/);
	});
});

describe("the icon is LockedIn's logo", () => {
	const svg = read("build/icon-flat.svg");
	it("three blocks in the logo's colours on the ink of the app's bar, from the look's own colours", () => {
		const fills = [...svg.matchAll(/<rect[^>]*fill="(#[0-9A-Fa-f]{6})"/g)].map((m) => m[1]!.toUpperCase());
		assert.deepEqual(fills, [LOOK.ink, MODULE_COLOURS.tangerine, MODULE_COLOURS.lime, MODULE_COLOURS.rose].map((c) => c.toUpperCase()));
	});
	it("the blocks sit as they do in the logo: one above, two below", () => {
		const logo = read("components/lockedin/icons.tsx");
		const at = (src: string) => [...src.matchAll(/<rect[^>]*\bx="([\d.]+)" y="([\d.]+)" width="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
		const inLogo = at(logo.slice(logo.indexOf("export function Logo"), logo.indexOf("/** A ring that fills"))).map(([x, y]) => [x! > 10, y! > 10]);
		const inIcon = at(svg).slice(1).map(([x, y]) => [x! > 400, y! > 400]);
		assert.deepEqual(inIcon, inLogo);
	});
	it("one flat drawing makes every system's icon; the engine's layered Mac icon is gone", () => {
		for (const f of ["build/icon.icns", "build/icon.ico", "build/icon.png"]) assert.ok(fs.statSync(path.join(ROOT, f)).size > 1000, f);
		assert.ok(!fs.existsSync(path.join(ROOT, "build", "icon.icon")));
		assert.match(yml, /^  icon: build\/icon\.icns$/m);
	});
});

describe("four downloads, nothing signed with a certificate (V-105)", () => {
	it("macOS is ad-hoc signed, with the hardened runtime off and no notarization", () => {
		assert.match(yml, /^  identity: "-"$/m);
		assert.match(yml, /^  hardenedRuntime: false$/m);
		assert.match(yml, /^  notarize: false$/m);
	});
	it("macOS makes a DMG to install from and a ZIP for LockedIn's own updater, named by architecture", () => {
		assert.match(yml, /^  target:\n    - dmg\n    - zip\n  artifactName: "\$\{productName\}-\$\{version\}-mac-\$\{arch\}\.\$\{ext\}"$/m);
	});
	it("Linux is an AppImage only; Windows is the per-user installer", () => {
		assert.doesNotMatch(yml, /target: deb/);
		assert.match(yml, /target: AppImage/);
		assert.match(yml, /target: nsis/);
	});
});

describe("LockedIn's screens inside the desktop window", () => {
	const css = read("components/lockedin/lockedin.css");
	const root = read("components/lockedin/root.tsx");
	it("the app marks itself with the system it is on, from the shell", () => {
		assert.match(root, /data-desktop=\{desktop\?\.platform\}/);
		assert.match(root, /window\.lh/);
	});
	it("the bars are what the window is dragged by; what can be pressed on them is not", () => {
		assert.match(css, /\.li-root\[data-desktop\] :is\(\.li-rail, \.li-focus-top\) \{ -webkit-app-region: drag; \}/);
		assert.match(css, /\.li-root\[data-desktop\] :is\(\.li-rail, \.li-focus-top\) :is\(a, button, input[^)]*\) \{ -webkit-app-region: no-drag; \}/);
	});
	it("on a Mac the bars leave room at the left for the window's buttons, whatever the zoom", () => {
		assert.match(css, /\.li-root\[data-desktop="darwin"\] :is\(\.li-rail, \.li-focus-top\) \{ padding-left: calc\(92px \/ var\(--li-zoom, 1\)\); \}/);
		assert.match(root, /"--li-zoom"/);
	});
	it("on Windows and Linux they leave the room the system says its buttons take, at the right", () => {
		assert.match(css, /data-desktop\]:not\(\[data-desktop="darwin"\]\) :is\(\.li-rail, \.li-focus-top\) \{ padding-right: calc\(16px \+ max\(0px, 100vw - env\(titlebar-area-x, 0px\) - env\(titlebar-area-width, 100vw\)\)\); \}/);
	});
	it("setup, which has no bar, can be dragged by a strip above it", () => {
		assert.match(css, /\.li-root\[data-desktop\] \.li-setup::before \{[^}]*-webkit-app-region: drag; \}/);
	});
	it("anything drawn over the page is not a drag region, so its buttons in the top strip can be pressed", () => {
		// The first desktop build froze for Jiven on Progress → Milestones: the panel's Close sat over the bar, which took the click.
		const rule = css.split("\n").find((l) => l.includes("-webkit-app-region: no-drag") && l.includes(".li-side-back"));
		assert.ok(rule, "no rule takes overlays out of the drag region");
		// Every layer the stylesheet fixes over the page must be in it (the setup strip is itself the drag region).
		const fixed = [...css.matchAll(/^(\.li-[a-z-]+) \{[^}]*position: fixed/gm)].map((m) => m[1]!);
		assert.ok(fixed.length >= 5, String(fixed));
		for (const layer of fixed) assert.ok(rule.includes(layer), `${layer} is fixed over the page but can still be dragged through`);
	});
	it("in a browser nothing changes: every rule needs the mark", () => {
		for (const l of css.split("\n").filter((x) => x.includes("app-region"))) assert.ok(l.includes("[data-desktop"), l.slice(0, 80));
	});
});

describe("the engine's server check fits LockedIn", () => {
	it("it asks for /app, because / answers with a redirect", () => {
		const src = read("scripts/smoke-server.mjs");
		assert.match(src, /const first = `\$\{url\}\/app`;/);
		assert.doesNotMatch(src, /boot = await get\(url\);/);
	});
});

describe("the release workflow (plan 8.1)", () => {
	const require = createRequire(import.meta.url);
	const yaml = require("js-yaml") as { load(source: string): unknown };
	const text = read(".github/workflows/release.yml");
	const wf = yaml.load(text) as { on: Record<string, unknown>; jobs: Record<string, { needs?: string | string[]; if?: string; strategy?: { matrix: { include: { os: string; platform: string; builder_args: string }[] } }; steps: { name?: string; run?: string; if?: string }[] }> };
	it("builds four installers, each on its own system", () => {
		assert.deepEqual(wf.jobs.package!.strategy!.matrix.include.map((m) => [m.platform, m.builder_args]), [
			["mac-arm64", "--mac --arm64"], ["mac-x64", "--mac --x64"], ["windows-x64", "--win --x64"], ["linux-x64", "--linux --x64"],
		]);
		assert.equal(new Set(wf.jobs.package!.strategy!.matrix.include.map((m) => m.os)).size, 4);
	});
	it("runs by hand (a rehearsal that publishes nothing) or on a v tag", () => {
		assert.deepEqual(Object.keys(wf.on).sort(), ["push", "workflow_dispatch"]);
		for (const step of wf.jobs.package!.steps.filter((s) => /upload|--publish always/.test(s.run ?? ""))) assert.match(step.if ?? "", /github\.event_name == 'push'/, step.name);
	});
	it("never publishes: uploads go to a draft, and nothing takes a release out of draft", () => {
		assert.doesNotMatch(text, /draft: false|--draft=false|make_latest|publishRelease|updateRelease/);
		assert.match(text, /draft: true/);
	});
	it("uses no signing secrets", () => {
		assert.doesNotMatch(text, /CSC_LINK|APPLE_ID|APPLE_TEAM_ID|APPLE_APP_SPECIFIC_PASSWORD/);
		const secrets = [...text.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]);
		assert.deepEqual([...new Set(secrets)], ["GITHUB_TOKEN"]);
	});
	it("a Mac build writes the manifest LockedIn's updater reads, and uploads only the DMG, the ZIP and that", () => {
		const mac = wf.jobs.package!.steps.filter((s) => (s.if ?? "").includes("runner.os == 'macOS'"));
		assert.ok(mac.some((s) => /electron-builder \$\{\{ matrix\.builder_args \}\} --publish never\n\s*node scripts\/mac-update-manifest\.mjs --arch/.test(s.run ?? "")));
		assert.ok(mac.some((s) => /gh release upload "\$GITHUB_REF_NAME" dist\/LockedIn-\*-mac-\$\{\{ matrix\.arch \}\}\.dmg dist\/LockedIn-\*-mac-\$\{\{ matrix\.arch \}\}\.zip dist\/latest-mac-\$\{\{ matrix\.arch \}\}\.json/.test(s.run ?? "")));
	});
	it("ends by checking the draft against the same list the checker's tests pin", () => {
		assert.equal(wf.jobs.verify!.needs, "package");
		assert.match(text, /for name in latest-mac-arm64\.json latest-mac-x64\.json latest\.yml latest-linux\.yml; do/);
		assert.match(text, /scripts\/verify-release\.ts verify/);
	});
});

