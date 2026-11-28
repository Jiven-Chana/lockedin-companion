// Which download fits this visitor (v4.0 plan 8.4). Pure, so the tests can
// run it: the page's script (site.js) and tests/companion-website.test.ts
// both import it.
//
// A Mac does not say which chip it has: every browser on a Mac reports
// "Intel". Chromium browsers can be asked (userAgentData); for the rest the
// page offers Apple Silicon, which is every Mac sold since 2020, with the
// Intel download one click away beside it.

export const SYSTEMS = [
	{ key: "macArm", name: "Mac", detail: "Apple Silicon (M1 or later)", file: (v) => `LockedIn-${v}-mac-arm64.dmg` },
	{ key: "macIntel", name: "Mac", detail: "Intel", file: (v) => `LockedIn-${v}-mac-x64.dmg` },
	{ key: "windows", name: "Windows", detail: "64-bit", file: (v) => `LockedIn-${v}-x64-setup.exe` },
	{ key: "linux", name: "Linux", detail: "64-bit AppImage", file: (v) => `LockedIn-${v}-x86_64.AppImage` },
];

/** The system key for a visitor, or null on a phone or anything LockedIn has no download for. */
export function pickSystem({ userAgent = "", platform = "", architecture = "", touchPoints = 0 } = {}) {
	const ua = userAgent.toLowerCase();
	const pf = platform.toLowerCase();
	if (/iphone|ipad|ipod|android/.test(ua)) return null;
	// An iPad asking for the desktop site says it is a Mac, but has a touch screen.
	if ((pf.startsWith("mac") || ua.includes("macintosh")) && touchPoints > 1) return null;
	if (pf.startsWith("mac") || ua.includes("macintosh") || ua.includes("mac os x")) return architecture.toLowerCase() === "x86" ? "macIntel" : "macArm";
	if (pf.startsWith("win") || ua.includes("windows")) return "windows";
	if (ua.includes("cros")) return null;
	if (pf.startsWith("linux") || ua.includes("linux") || ua.includes("x11")) return "linux";
	return null;
}

/** The four downloads of a published release, by system key. `assets` is GitHub's list for the release. */
export function downloadsFor(version, assets) {
	const out = {};
	for (const s of SYSTEMS) {
		const found = assets.find((a) => a.name === s.file(version));
		if (found) out[s.key] = { url: found.browser_download_url, size: found.size };
	}
	return out;
}

/** "196 MB". */
export const megabytes = (bytes) => `${Math.round(bytes / (1024 * 1024))} MB`;
