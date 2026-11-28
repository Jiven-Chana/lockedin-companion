/**
 * v4.0 Part 2: ChatGPT sign-in in the app students download. The rehearsal
 * build of 28 Nov stopped at setup's first step: "ChatGPT sign-in isn't
 * available in this build yet", with the button and Next both off. Jiven:
 * "Without chatgpt or claude sign in this thing is a load of crap."
 *
 * In the desktop app the shell signs in, not the server. LockedIn's server
 * reported "not available" there, and its screen only ever asked the server.
 * Now the server asks the shell for the status, and the screen asks the shell
 * to sign in, cancel, allow background use and sign out.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { lockedIn, shellChatGPT } from "../components/lockedin/api.ts";
import { createAiPort } from "../src/server/companion/lh-port.ts";

const ROOT = path.join(import.meta.dirname, "..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf-8");
const g = globalThis as unknown as { window?: unknown; fetch: typeof fetch };
const realFetch = g.fetch;
const signedOut = { available: true, pending: false, allowBackgroundUse: true, activeId: null, accounts: [], error: null };
const signedIn = { ...signedOut, activeId: "acc-1", accounts: [{ id: "acc-1", email: "s@example.ac.uk", registration: "r", connected: true, planEnabled: true }] };

/** A stand-in for the desktop shell's bridge, and for the server, that write down what they were asked. */
function desktop(start: object = signedOut, web = false) {
	const asked: string[] = [];
	let now: Record<string, unknown> = { ...start };
	const chatgpt = {
		status: async () => { asked.push("shell status"); return now; },
		login: async () => { asked.push("shell login"); now = { ...now, pending: true }; return now; },
		cancel: async () => { asked.push("shell cancel"); return now; },
		consent: async (enabled: boolean) => { asked.push(`shell consent ${enabled}`); return now; },
		logout: async (id: string) => { asked.push(`shell logout ${id}`); now = { ...signedOut }; return now; },
	};
	g.window = { lh: { chatgpt, ...(web ? { subscriptionTransport: "web" } : {}) } };
	g.fetch = (async (url: string, init?: { method?: string; body?: string }) => {
		asked.push(`server ${init?.method ?? "GET"} ${String(url).replace("/api/companion", "")}${init?.body ? ` ${init.body}` : ""}`);
		return new Response(JSON.stringify({ status: { ready: false } }), { status: 200 });
	}) as unknown as typeof fetch;
	return asked;
}
afterEach(() => {
	delete g.window;
	g.fetch = realFetch;
	delete process.env.LH_DESKTOP_SERVER;
	delete process.env.LH_DESKTOP_API_SECRET;
});

describe("the screen asks the desktop shell, then the server", () => {
	it("in a browser there is no shell: the server does it, as before", async () => {
		assert.equal(shellChatGPT(), null);
		g.fetch = (async () => new Response(JSON.stringify({ browserAction: "https://auth.example/x", status: {} }), { status: 200 })) as unknown as typeof fetch;
		const r = await lockedIn.ai.chatgpt("login");
		assert.deepEqual([r.shell, r.browserAction], [false, "https://auth.example/x"]);
	});

	const cases: Array<[string, () => Promise<unknown>, object, string[]]> = [
		["sign in: the shell opens the browser, the server keeps its records", () => lockedIn.ai.chatgpt("login"), signedOut, ["shell login", 'server POST /ai/chatgpt {"op":"login"}']],
		["cancel", () => lockedIn.ai.chatgpt("cancel"), signedOut, ["shell cancel", 'server POST /ai/chatgpt {"op":"cancel"}']],
		["allow background use", () => lockedIn.ai.chatgpt("consent", true), signedIn, ["shell consent true", 'server POST /ai/chatgpt {"op":"consent","enabled":true}']],
		["sign out names the account that is signed in", () => lockedIn.ai.chatgpt("logout"), signedIn, ["shell status", "shell logout acc-1", 'server POST /ai/chatgpt {"op":"logout"}']],
		["sign out with nobody signed in asks the shell nothing more", () => lockedIn.ai.chatgpt("logout"), signedOut, ["shell status", 'server POST /ai/chatgpt {"op":"logout"}']],
		["Disconnect in Me signs out through the shell first", () => lockedIn.ai.disconnect("chatgpt"), signedIn, ["shell status", "shell logout acc-1", "server DELETE /ai?provider=chatgpt"]],
		["disconnecting an API key never touches the shell", () => lockedIn.ai.disconnect("anthropic"), signedIn, ["server DELETE /ai?provider=anthropic"]],
	];
	for (const [name, act, start, expected] of cases) {
		it(name, async () => {
			const asked = desktop(start);
			await act();
			assert.deepEqual(asked, expected);
		});
	}

	it("says the shell was asked, and passes on what it could not do", async () => {
		desktop();
		(g.window as { lh: { chatgpt: { login: () => Promise<object> } } }).lh.chatgpt.login = async () => ({ ...signedOut, error: "A sign-in is already open in your browser." });
		const r = await lockedIn.ai.chatgpt("login");
		assert.deepEqual([r.shell, r.error], [true, "A sign-in is already open in your browser."]);
	});

	it("the engine's own browser mode for developers still goes through the server", () => {
		desktop(signedOut, true);
		assert.equal(shellChatGPT(), null);
	});

	it("the sign-in button does not reserve a browser tab in the desktop app, and wants no address back", () => {
		const src = read("components/lockedin/screens/connect.tsx");
		assert.match(src, /const tab = shellChatGPT\(\) \? null : window\.open\("about:blank", "_blank"\);/);
		assert.match(src, /if \(r\.shell\) \{/);
	});
});

describe("the server asks the desktop shell for the status", () => {
	it("in the desktop app with no line to the shell (a fault), it says not available and does not throw", async () => {
		process.env.LH_DESKTOP_SERVER = "1";
		const s = await createAiPort().chatgptStatus();
		assert.deepEqual([s.available, s.connected], [false, false]);
	});
	it("in the desktop app, sign-in controls are the shell's: the server does nothing and reports no fault", async () => {
		process.env.LH_DESKTOP_SERVER = "1";
		assert.deepEqual(await createAiPort().chatgptControl("login", {}, new Request("http://127.0.0.1:3000/api/companion/ai/chatgpt")), {});
	});
	it("the status is read over the engine's private line, not from the browser-only owner", () => {
		const src = read("src/server/companion/lh-port.ts");
		assert.match(src, /if \(!browserOnlyMode\(\)\) \{\s+try \{\s+return fromChatGPT\(\(await chatGPTRequest/);
	});
});
