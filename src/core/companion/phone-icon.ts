/**
 * The phone app's icon, drawn from the desktop's (v4.2, V-126). One drawing
 * (build/icon-flat.svg: the three blocks of the logo on the ink) is the
 * icon on every system, the website and the phone.
 *
 * The desktop drawing is inset in a 1024 canvas, as macOS expects. A phone's
 * home screen and a browser tab want the square to fill the picture, so the
 * ink square becomes the whole 192 by 192 and the blocks keep their place
 * inside it. No imports: scripts/make-icons.mjs loads this file as it is.
 */
export function phoneIconSvg(flatSvg: string): string {
	const rects = [...flatSvg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="([\d.]+)" fill="(#[0-9A-Fa-f]{6})"\/>/g)].map((r) => ({ x: Number(r[1]), y: Number(r[2]), w: Number(r[3]), h: Number(r[4]), rx: Number(r[5]), fill: r[6]! }));
	const [square, ...blocks] = rects;
	if (!square || blocks.length !== 3) throw new Error("build/icon-flat.svg is not the ink square and three blocks");
	const size = 192;
	const k = size / square.w;
	const n = (v: number) => String(Math.round(v * 100) / 100);
	const drawn = blocks.map((b) => `<rect x="${n((b.x - square.x) * k)}" y="${n((b.y - square.y) * k)}" width="${n(b.w * k)}" height="${n(b.h * k)}" rx="${n(b.rx * k)}" fill="${b.fill}"/>`);
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="${n(square.rx * k)}" fill="${square.fill}"/>${drawn.join("")}</svg>\n`;
}
