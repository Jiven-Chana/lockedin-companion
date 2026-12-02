/**
 * v4.1, Claude Code as a way to connect (V-119). Jiven, 29 Nov: "I want to
 * investigate whether a user could sign in with claude, it would give it an
 * extra route to onboard users. Chatgpt works seemlessly but I wonder if
 * there is a way to get claude to work like that."
 *
 * Anthropic does not allow another app to offer Claude sign-in. It does
 * allow a student's own, unmodified Claude Code, signed in with their own
 * plan. LockedIn finds out, at no AI usage, whether Claude Code is on the
 * computer, new enough and signed in; it never signs anyone in or out and
 * never reads a token.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
	AI_PROVIDERS,
	aiReadiness,
	chooseModels,
	claudeCodeBlocker,
	claudeCodeStep,
	claudePlanLabel,
	CONNECT_COPY,
	PROVIDER_LABEL,
	type AiStatus,
	type CatalogModel,
	type ClaudeCodeFacts,
	type KeyProvider,
	type SlotChoices,
} from "../src/core/companion/index.ts";
import { CLAUDE_VERSION_TIMEOUT_MS } from "../src/agent/claude-code/installation.ts";
import { CompanionAi, type AiPort } from "../src/server/companion/ai.ts";
import { CompanionError } from "../src/server/companion/errors.ts";
import { parseClaudeSignIn } from "../src/server/companion/lh-port.ts";

const ROOT = path.join(import.meta.dirname, "..");
const model = (id: string): CatalogModel => ({ id, name: `Claude ${id}`, provider: "claude-code", input: ["text", "image"], reasoning: true, supportedLevels: ["low", "medium", "high", "xhigh", "max"], cost: null });
const CATALOG = [model("opus"), model("sonnet"), model("haiku")];
const facts = (over: Partial<ClaudeCodeFacts> = {}): ClaudeCodeFacts => ({ state: "meets-minimum", version: "2.1.332", minimumVersion: "2.1.259", signedIn: true, plan: "max", enabled: false, ...over });
const NO_CHATGPT: AiStatus["chatgpt"] = { connected: false, pending: false, allowBackgroundUse: false, email: null, error: null, available: true };
const NO_KEYS: Record<KeyProvider, boolean> = { anthropic: false, openai: false, openrouter: false };

describe("where a student is with Claude Code", () => {
	const cases: [string, ClaudeCodeFacts | undefined, ReturnType<typeof claudeCodeStep>][] = [
		["this build cannot tell", undefined, "install"],
		["not on the computer", facts({ state: "not-found", version: null, signedIn: null, plan: null }), "install"],
		["too old", facts({ state: "update-required", version: "2.0.1" }), "update"],
		// v4.2 (V-124): a check that failed is not "too old". On a Mac a just-updated Claude Code can take over 5 s to answer.
		["its version could not be read", facts({ state: "version-unchecked", version: null }), "unchecked"],
		["switched on, then a check that failed", facts({ enabled: true, state: "version-unchecked", version: null, signedIn: null, plan: null }), "unchecked"],
		["there, but signed out", facts({ signedIn: false, plan: null }), "signin"],
		["there and signed in: one press connects", facts(), "ready"],
		["whether it is signed in could not be asked: let them try", facts({ signedIn: null, plan: null }), "ready"],
		["switched on and usable", facts({ enabled: true }), "connected"],
		["switched on, then signed out", facts({ enabled: true, signedIn: false }), "signin"],
		["switched on, then removed", facts({ enabled: true, state: "not-found", version: null }), "install"],
	];
	for (const [name, f, step] of cases) it(name, () => assert.equal(claudeCodeStep(f), step));

	it("the plan is named as Claude Code reports it, and nothing else is passed on", () => {
		assert.equal(claudePlanLabel("max"), "Max");
		assert.equal(claudePlanLabel("pro"), "Pro");
		assert.equal(claudePlanLabel(null), null);
		assert.equal(claudePlanLabel("someone@example.com"), null, "anything that is not a plain word is dropped");
	});
});

describe("the models and whether sessions can run", () => {
	it("it is a provider like the others, named in plain words", () => {
		assert.ok((AI_PROVIDERS as readonly string[]).includes("claude-code"));
		assert.equal(PROVIDER_LABEL["claude-code"], "Claude Code");
	});

	it("Choose for me: Sonnet teaches and draws, Haiku helps (the pattern of the Anthropic key, O-2)", () => {
		const r = chooseModels("claude-code", CATALOG);
		assert.deepEqual(r.missing, []);
		assert.deepEqual([r.slots.strong?.model.id, r.slots.cheap?.model.id, r.slots.vision?.model.id], ["sonnet", "haiku", "sonnet"]);
		assert.equal(r.slots.strong?.thinkingLevel, "low");
	});

	const slots = chooseModels("claude-code", CATALOG).slots;
	const ready = (claudeCode: ClaudeCodeFacts | undefined, s: SlotChoices = slots) => aiReadiness({ chatgpt: NO_CHATGPT, keys: NO_KEYS, slots: s, catalog: CATALOG, claudeCode });

	it("connected and its models chosen: ready, on Claude Code", () => {
		assert.deepEqual(ready(facts({ enabled: true })), { provider: "claude-code", modelsReady: true, ready: true, blocker: null });
	});
	it("found and signed in but not switched on is not a connection", () => {
		assert.deepEqual(ready(facts(), {}), { provider: null, modelsReady: false, ready: false, blocker: "Connect your AI to start." });
	});
	it("signed out afterwards: sessions stop with the reason, not with 'pick a model'", () => {
		const r = ready(facts({ enabled: true, signedIn: false }));
		assert.equal(r.ready, false);
		assert.equal(r.blocker, CONNECT_COPY.claudeCode.blocker.signin);
	});
	it("removed afterwards", () => {
		assert.equal(ready(facts({ enabled: true, state: "not-found", version: null })).blocker, CONNECT_COPY.claudeCode.blocker.install);
	});
	it("grown too old afterwards: the reason names the version found and the one needed (V-124)", () => {
		const says = ready(facts({ enabled: true, state: "update-required", version: "2.0.1" })).blocker;
		assert.equal(says, "Claude Code 2.0.1 on this computer is older than LockedIn needs (2.1.259). Update it, then press Check again.");
	});
	it("a check that failed afterwards is said as that, never as 'too old' (V-124)", () => {
		const says = ready(facts({ enabled: true, state: "version-unchecked", version: null, signedIn: null, plan: null })).blocker;
		assert.equal(says, "LockedIn couldn't check Claude Code on this computer. Press Check again.");
		assert.doesNotMatch(says ?? "", /old|update/i);
	});
	it("the words for each step: only a version that was read is called old", () => {
		assert.equal(claudeCodeBlocker("unchecked", facts({ state: "version-unchecked", version: null })), CONNECT_COPY.claudeCode.blocker.unchecked);
		assert.equal(claudeCodeBlocker("update", facts({ state: "update-required", version: "2.1.200" })), CONNECT_COPY.claudeCode.blocker.update("2.1.200", "2.1.259"));
		assert.equal(claudeCodeBlocker("signin", facts()), CONNECT_COPY.claudeCode.blocker.signin);
		assert.equal(claudeCodeBlocker("install", facts()), CONNECT_COPY.claudeCode.blocker.install);
		assert.equal(claudeCodeBlocker("ready", facts()), null);
		assert.equal(claudeCodeBlocker("connected", facts()), null);
		// "too old" with no version to name (it should not happen) still reads as a sentence.
		assert.equal(CONNECT_COPY.claudeCode.blocker.update(null, "2.1.259"), "Claude Code on this computer is older than LockedIn needs (2.1.259). Update it, then press Check again.");
	});
	it("the engine gives a just-updated Claude Code time to answer its first check (V-124)", () => {
		// Measured on a Mac, 1 Dec 2026: a never-run copy of 2.1.333 took 5.16 s to print its version, then 0.02 s.
		assert.ok(CLAUDE_VERSION_TIMEOUT_MS >= 20_000);
	});
	it("ChatGPT's own rules are untouched", () => {
		const chatgpt = { ...NO_CHATGPT, connected: true, allowBackgroundUse: true };
		const cat = [{ ...model("gpt-6-sol"), provider: "chatgpt" }, { ...model("gpt-6-luna"), provider: "chatgpt" }];
		const r = aiReadiness({ chatgpt, keys: NO_KEYS, slots: chooseModels("chatgpt", cat).slots, catalog: cat, claudeCode: facts() });
		assert.equal(r.provider, "chatgpt");
		assert.equal(r.ready, true);
	});
});

class FakePort implements AiPort {
	facts: ClaudeCodeFacts = facts();
	stored: SlotChoices = {};
	probes: number[] = [];
	async chatgptStatus() { return { ...NO_CHATGPT }; }
	async chatgptControl() { return {}; }
	keysPresent() { return { ...NO_KEYS }; }
	saveKey() { return { ok: true as const }; }
	deleteKey() {}
	async catalog() { return this.facts.enabled && this.facts.state === "meets-minimum" ? CATALOG : []; }
	slots() { return structuredClone(this.stored); }
	writeSlots(slots: SlotChoices | null) { this.stored = slots ? structuredClone(slots) : {}; return { ok: true as const }; }
	voiceKeyPresent() { return false; }
	async saveVoiceKey() { return { ok: true as const }; }
	deleteVoiceKey() {}
	claudeCodeEnabled() { return this.facts.enabled; }
	async claudeCode(maxAgeMs: number) { this.probes.push(maxAgeMs); return { ...this.facts }; }
	setClaudeCode(enabled: boolean) { this.facts = { ...this.facts, enabled }; }
}

function setup() {
	const port = new FakePort();
	const events: [string, Record<string, unknown>][] = [];
	const ai = new CompanionAi(port, async () => null, (type, data) => events.push([type, data]));
	return { port, ai, events };
}

describe("connecting through Claude Code", () => {
	it("found and signed in: one press switches it on, chooses the models and says so in the log", async () => {
		const { port, ai, events } = setup();
		const before = await ai.status({ probe: true });
		assert.equal(before.ready, false);
		assert.equal(claudeCodeStep(before.claudeCode), "ready");
		const after = await ai.claudeCode("connect");
		assert.equal(port.facts.enabled, true);
		assert.equal(after.ready, true);
		assert.equal(after.provider, "claude-code");
		assert.deepEqual([after.slots.strong?.model.id, after.slots.cheap?.model.id, after.slots.vision?.model.id], ["sonnet", "haiku", "sonnet"]);
		assert.deepEqual(events.at(-1), ["ai_connected", { provider: "claude-code", via: "cli", plan: "max", models: { strong: "claude-code/sonnet@low", cheap: "claude-code/haiku", vision: "claude-code/sonnet" } }]);
	});

	const refused: [string, Partial<ClaudeCodeFacts>, string, string][] = [
		["not on the computer", { state: "not-found", version: null, signedIn: null, plan: null }, "claude_code_install", CONNECT_COPY.claudeCode.blocker.install],
		["signed out", { signedIn: false, plan: null }, "claude_code_signin", CONNECT_COPY.claudeCode.blocker.signin],
		["too old", { state: "update-required", version: "2.0.1" }, "claude_code_update", CONNECT_COPY.claudeCode.blocker.update("2.0.1", "2.1.259")],
		["could not be checked", { state: "version-unchecked", version: null, signedIn: null, plan: null }, "claude_code_unchecked", CONNECT_COPY.claudeCode.blocker.unchecked],
	];
	for (const [name, over, code, says] of refused)
		it(`${name}: refused in plain words, and nothing is switched on`, async () => {
			const { port, ai } = setup();
			port.facts = facts(over);
			await assert.rejects(ai.claudeCode("connect"), (e) => e instanceof CompanionError && e.code === code && e.status === 409 && e.message === says);
			assert.equal(port.facts.enabled, false);
			assert.deepEqual(port.stored, {});
		});

	it("\"Check again\" asks afresh and changes nothing", async () => {
		const { port, ai } = setup();
		const s = await ai.claudeCode("check");
		assert.equal(port.facts.enabled, false);
		assert.equal(s.claudeCode?.plan, "max");
		assert.equal(port.probes.at(-1), 0, "a fresh look, not a remembered one");
	});

	it("disconnecting switches it off and clears its models; it never signs the student out of Claude Code", async () => {
		const { port, ai, events } = setup();
		await ai.claudeCode("connect");
		const s = await ai.disconnect("claude-code", new Request("http://localhost/"));
		assert.equal(port.facts.enabled, false);
		assert.equal(port.facts.signedIn, true);
		assert.deepEqual(port.stored, {});
		assert.equal(s.ready, false);
		assert.deepEqual(events.at(-1), ["ai_disconnected", { provider: "claude-code" }]);
	});

	it("an unknown op is refused", async () => {
		await assert.rejects(setup().ai.claudeCode("login"), (e) => e instanceof CompanionError && e.status === 400);
	});

	it("a build whose port cannot tell says so", async () => {
		const { port, ai } = setup();
		(port as Partial<FakePort>).claudeCode = undefined;
		await assert.rejects(ai.claudeCode("connect"), (e) => e instanceof CompanionError && e.code === "not_available");
		assert.equal((await ai.status()).claudeCode, undefined);
	});

	it("the status asked for by every page does not start Claude Code while it is switched off", async () => {
		const { port, ai } = setup();
		await ai.status();
		await ai.ready();
		assert.deepEqual(port.probes, [], "no look at all while it is off");
		await ai.claudeCode("connect");
		port.probes.length = 0;
		await ai.ready();
		assert.deepEqual(port.probes, [300_000], "once it is on, a remembered answer up to five minutes old will do");
	});
});

describe("reading Claude Code's own answer about its sign-in", () => {
	const cases: [string, string, { signedIn: boolean | null; plan: string | null }][] = [
		["signed in on a plan", JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "someone@example.com", orgName: "Someone", subscriptionType: "max" }), { signedIn: true, plan: "max" }],
		["signed in with an API key: no plan", JSON.stringify({ loggedIn: true, authMethod: "api_key" }), { signedIn: true, plan: null }],
		["signed out", JSON.stringify({ loggedIn: false }), { signedIn: false, plan: null }],
		["signed out, with a plan left in the answer", JSON.stringify({ loggedIn: false, subscriptionType: "pro" }), { signedIn: false, plan: null }],
		["a plan that is not one plain word", JSON.stringify({ loggedIn: true, subscriptionType: "max; rm -rf" }), { signedIn: true, plan: null }],
		["not an answer at all", "Error: unknown command", { signedIn: null, plan: null }],
		["nothing", "", { signedIn: null, plan: null }],
	];
	for (const [name, stdout, expected] of cases) it(name, () => assert.deepEqual(parseClaudeSignIn(stdout), expected));

	it("only the two fields are kept: no e-mail address, no organisation", () => {
		const out = parseClaudeSignIn(JSON.stringify({ loggedIn: true, email: "someone@example.com", orgId: "o", orgName: "Someone", subscriptionType: "max" }));
		assert.deepEqual(Object.keys(out).sort(), ["plan", "signedIn"]);
	});
});

describe("the words (Anthropic's rules for naming Claude Code)", () => {
	it("plain words, no promise of a Claude sign-in, and what it costs is said", () => {
		const c = CONNECT_COPY.claudeCode;
		assert.equal(c.button, "Use Claude Code");
		assert.equal(c.signedIn("max"), "Signed in on this computer (Max plan)");
		assert.equal(c.signedIn(null), "Signed in on this computer");
		assert.match(c.costs, /your own Claude plan/);
		assert.match(c.costs, /never sees your Claude sign-in/);
		assert.equal(c.steps.length, 3);
		for (const words of [c.button, c.title, c.costs, ...c.steps]) assert.ok(!/sign in with claude\b(?! account)/i.test(words) || /Claude account/.test(words), `"${words}" does not offer a Claude sign-in of LockedIn's own`);
	});

	it("no screen or server file of LockedIn's opens a Claude sign-in page or reads a token", () => {
		for (const rel of ["components/lockedin/screens/connect.tsx", "src/server/companion/ai.ts", "src/server/companion/lh-port.ts"]) {
			const src = fs.readFileSync(path.join(ROOT, rel), "utf-8");
			assert.ok(!/claude\.ai\/(login|oauth)|oauth\/authorize|\.credentials\.json|accessToken|refreshToken/i.test(src), `${rel} has nothing to do with Claude's sign-in`);
		}
	});

	it("the route is documented", () => {
		assert.match(fs.readFileSync(path.join(ROOT, "docs", "companion", "API.md"), "utf-8"), /\/ai\/claude-code/);
		assert.ok(fs.existsSync(path.join(ROOT, "app", "api", "companion", "ai", "claude-code", "route.ts")));
	});
});
