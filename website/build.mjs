// Build the download site (v4.0 plan 8.4): copy website/ to an output folder
// and write the latest PUBLISHED release into the page, so a visitor's
// browser never has to ask GitHub anything.
//
//   node website/build.mjs --out _site
//   node website/build.mjs --out _site --release some-release.json   (a saved GitHub release, for a preview or a test)
//
// With no published release the page says "Coming soon" and offers the
// source code. A draft release is never read: only Jiven publishing one
// changes what the site offers.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { downloadsFor } from "./pick.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const out = path.resolve(arg("out") ?? path.join(here, "..", "_site"));
const REPO = process.env.GITHUB_REPOSITORY ?? "Jiven-Chana/lockedin-companion";

/** The release as the page needs it. Null when nothing is published. */
export function releaseForPage(release) {
	if (!release || release.draft || typeof release.tag_name !== "string") return null;
	const version = release.tag_name.replace(/^v/, "");
	const files = downloadsFor(version, Array.isArray(release.assets) ? release.assets : []);
	if (Object.keys(files).length === 0) return null;
	// The first lines of the release's notes, as plain sentences.
	const notes = String(release.body ?? "").split(/\r?\n/).map((l) => l.replace(/^[-*#\s]+/, "").trim()).filter(Boolean).slice(0, 4);
	return { version, date: typeof release.published_at === "string" ? release.published_at.slice(0, 10) : null, notes, files, page: release.html_url ?? null };
}

async function latestRelease() {
	const saved = arg("release");
	if (saved) return JSON.parse(readFileSync(saved, "utf8"));
	const headers = { accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
	const response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers });
	if (response.status === 404) return null; // nothing published yet
	if (!response.ok) throw new Error(`GitHub answered ${response.status} for the latest release`);
	return response.json();
}

export async function build() {
	const release = releaseForPage(await latestRelease());
	rmSync(out, { recursive: true, force: true });
	mkdirSync(out, { recursive: true });
	for (const name of ["index.html", "styles.css", "site.js", "pick.js", "icon.svg"]) cpSync(path.join(here, name), path.join(out, name));
	const page = readFileSync(path.join(out, "index.html"), "utf8");
	const slot = /(<script type="application\/json" id="release">)[\s\S]*?(<\/script>)/;
	if (!slot.test(page)) throw new Error("index.html has lost its release slot");
	// "<" is escaped so nothing in a release's notes can end the script element.
	writeFileSync(path.join(out, "index.html"), page.replace(slot, `$1${JSON.stringify(release).replace(/</g, "\\u003c")}$2`));
	// GitHub Pages: serve the files as they are.
	writeFileSync(path.join(out, ".nojekyll"), "");
	console.log(release ? `site built for version ${release.version}: ${Object.keys(release.files).join(", ")}` : "site built with no published release: Coming soon");
	return release;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build();
