// Regenerate every app icon from the one flat drawing, build/icon-flat.svg:
// LockedIn's three blocks on the ink of its bar (v4.0).
//
//   build/icon.ico   Windows (.ico with 16/24/32/48/64/128/256 PNG entries)
//   build/icon.png   Linux (512×512; AppImage and the desktop entry)
//   build/icon.icns  macOS (16 to 1024, packed by iconutil, so this step
//                    runs on a Mac only; elsewhere it is skipped and said so)
//
// The engine's layered macOS icon (build/icon.icon, compiled by Xcode 26)
// is gone: LockedIn uses the flat icon on every system (v4.0 plan 6.2).
//
// Each size is drawn straight from the SVG (resvg), which is sharper than
// shrinking a picture. The outputs are committed; run this only when the
// drawing changes: `node scripts/make-icons.mjs`.
import { Resvg } from "@resvg/resvg-js";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const svg = readFileSync(path.join(root, "build", "icon-flat.svg"), "utf8");

const render = (size) => new Resvg(svg, { fitTo: { mode: "width", value: size } }).render(size, size).asPng();

// ---- relay/web: the phone app's icon (v4.2, DECISIONS V-126) -------------
// The same three blocks on the ink, with the square filling the picture as a
// phone's home screen and a browser tab expect. The drawing rule is
// src/core/companion/phone-icon.ts, which tests/companion-milestone-path.test.ts
// holds the committed file to.
const { phoneIconSvg } = await import("../src/core/companion/phone-icon.ts");
const phoneSvg = phoneIconSvg(svg);
writeFileSync(path.join(root, "relay", "web", "icon.svg"), phoneSvg);
// The laptop app's own tab icon, when it is opened in a browser: the same picture (it was an older padlock mark).
writeFileSync(path.join(root, "app", "(lockedin)", "icon.svg"), phoneSvg);
const phonePng = new Resvg(phoneSvg, { fitTo: { mode: "width", value: 192 } }).render().asPng();
writeFileSync(path.join(root, "relay", "web", "icon-192.png"), phonePng);
console.log(`relay/web/icon.svg and icon-192.png — ${(phonePng.length / 1024).toFixed(1)} KB`);

// ---- build/icon.ico: ICONDIR + PNG entries ------------------------------
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];
const pngs = ICO_SIZES.map(render);
// Header (6) + one 16-byte directory entry per image, then the PNGs.
const header = Buffer.alloc(6 + ICO_SIZES.length * 16);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(ICO_SIZES.length, 4);
let offset = header.length;
ICO_SIZES.forEach((size, i) => {
	const e = 6 + i * 16;
	header.writeUInt8(size === 256 ? 0 : size, e); // 0 encodes 256
	header.writeUInt8(size === 256 ? 0 : size, e + 1);
	header.writeUInt8(0, e + 2); // colors
	header.writeUInt8(0, e + 3); // reserved
	header.writeUInt16LE(1, e + 4); // planes
	header.writeUInt16LE(32, e + 6); // bpp
	header.writeUInt32LE(pngs[i].length, e + 8);
	header.writeUInt32LE(offset, e + 12);
	offset += pngs[i].length;
});
const ico = Buffer.concat([header, ...pngs]);
writeFileSync(path.join(root, "build", "icon.ico"), ico);
console.log(`build/icon.ico  ${ICO_SIZES.join("/")} — ${(ico.length / 1024).toFixed(1)} KB`);

// ---- build/icon.png: the Linux icon -------------------------------------
const png512 = render(512);
writeFileSync(path.join(root, "build", "icon.png"), png512);
console.log(`build/icon.png  512×512 — ${(png512.length / 1024).toFixed(1)} KB`);

// ---- build/icon.icns: the macOS icon ------------------------------------
if (process.platform === "darwin") {
	const set = path.join(mkdtempSync(path.join(os.tmpdir(), "lockedin-icon-")), "icon.iconset");
	mkdirSync(set);
	for (const size of [16, 32, 128, 256, 512]) {
		writeFileSync(path.join(set, `icon_${size}x${size}.png`), render(size));
		writeFileSync(path.join(set, `icon_${size}x${size}@2x.png`), render(size * 2));
	}
	execFileSync("iconutil", ["-c", "icns", set, "-o", path.join(root, "build", "icon.icns")]);
	rmSync(path.dirname(set), { recursive: true, force: true });
	console.log("build/icon.icns 16 to 1024");
} else {
	console.log("build/icon.icns skipped: iconutil is on macOS only");
}
