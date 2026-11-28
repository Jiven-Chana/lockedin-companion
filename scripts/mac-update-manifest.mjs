// Write the small file LockedIn's own Mac updater reads (v4.0, V-111):
//
//   dist/latest-mac-<arch>.json   { version, file, sha256, size }
//
// for the ZIP electron-builder has just made, dist/LockedIn-<version>-mac-<arch>.zip.
// Run on each Mac build, after packaging:
//
//   node scripts/mac-update-manifest.mjs --arch arm64
//   node scripts/mac-update-manifest.mjs --arch x64 --version 4.0.0-rc.2 --dist dist
//
// The version defaults to package.json's. The release workflow uploads the
// ZIP and this file to the draft release; electron/mac-updater.cjs reads it
// from the latest published release and refuses a download whose size or
// SHA-256 differs.
import { createHash } from "node:crypto";
import { createReadStream, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg = (name, fallback) => {
	const i = process.argv.indexOf(`--${name}`);
	return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const arch = arg("arch", process.arch);
const version = arg("version", JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version);
const dist = path.resolve(root, arg("dist", "dist"));
if (!["arm64", "x64"].includes(arch)) {
	console.error(`--arch must be arm64 or x64, not ${arch}`);
	process.exit(1);
}
const file = `LockedIn-${version}-mac-${arch}.zip`;
const zip = path.join(dist, file);
let size;
try {
	size = statSync(zip).size;
} catch {
	console.error(`no ${file} in ${dist}: package the app first`);
	process.exit(1);
}
const hash = createHash("sha256");
for await (const chunk of createReadStream(zip)) hash.update(chunk);
const manifest = { version, file, sha256: hash.digest("hex"), size };
const out = path.join(dist, `latest-mac-${arch}.json`);
writeFileSync(out, `${JSON.stringify(manifest, null, "\t")}\n`);
console.log(`${path.relative(root, out)}  ${file}  ${size} bytes  sha256 ${manifest.sha256.slice(0, 16)}…`);
