/**
 * v4.0 (plan 7.1; DECISIONS V-106): the phone in the app students download.
 * LockedIn is two parts, a phone and a laptop, and the laptop only ever
 * learned the relay's address from a developer's `.env.local`. A downloaded
 * app has no such file, so it had no phone at all: Me said "The phone relay
 * isn't set up on this laptop (COMPANION_RELAY_URL)".
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { RELAY_RULES, relayUrlFor } from "../src/core/companion/index.ts";

const read = (p: string) => fs.readFileSync(path.join(import.meta.dirname, "..", p), "utf-8");

describe("which relay a copy of LockedIn uses", () => {
	const cases: Array<[string, Parameters<typeof relayUrlFor>[0], string | null]> = [
		["the downloaded app, with nothing set: the built-in relay", { desktopApp: true }, RELAY_RULES.productionUrl],
		["a developer's checkout, with nothing set: no phone, as before", { desktopApp: false }, null],
		["a test: no phone, so the real relay is never reached", { override: undefined, desktopApp: false }, null],
		["a developer's own relay wins, in a checkout", { override: "http://localhost:8787", desktopApp: false }, "http://localhost:8787"],
		["and in the downloaded app", { override: "https://relay.example.test", desktopApp: true }, "https://relay.example.test"],
		["\"off\" turns the phone off, even in the downloaded app", { override: "off", desktopApp: true }, null],
		["an empty setting is no setting", { override: "  ", desktopApp: true }, RELAY_RULES.productionUrl],
	];
	for (const [name, input, expected] of cases) it(name, () => assert.equal(relayUrlFor(input), expected));

	it("the built-in address is the relay on Jiven's Cloudflare account, over HTTPS", () => {
		assert.equal(RELAY_RULES.productionUrl, "https://lockedin-relay.lockedin-relay.workers.dev");
	});
	it("the server asks this rule, and knows it is the downloaded app from the shell", () => {
		const src = read("src/server/companion/default.ts");
		assert.match(src, /relayUrlFor\(\{ override: env\.COMPANION_RELAY_URL, desktopApp: env\.LH_DESKTOP_SERVER === "1" \}\)/);
		assert.ok(!/COMPANION_RELAY_URL\?\.startsWith/.test(src));
	});
	it("no test file names the real relay as something to call", () => {
		const tests = fs.readdirSync(path.join(import.meta.dirname)).filter((f) => f.startsWith("companion-") && f !== "companion-relay-address.test.ts");
		for (const f of tests) assert.ok(!read(path.join("tests", f)).includes("lockedin-relay.lockedin-relay.workers.dev"), f);
	});
	it("the rule for whoever changes the relay is written down: old apps must keep working", () => {
		assert.match(read("relay/README.md"), /An existing route never changes its meaning/);
		assert.match(read("docs/companion/API.md"), /never changes the meaning of an existing route/);
	});
});
