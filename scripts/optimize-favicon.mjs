/**
 * Rasterize the outlined header wordmark into the public icon set.
 *
 * Source: src/assets/brand/wordmark.svg
 * Outputs:
 *   public/favicon.svg            square SVG favicon
 *   public/favicon.png            48×48 tab icon
 *   public/favicon.ico            16 / 32 / 48 PNG-in-ICO
 *   public/apple-touch-icon.png   180×180 iOS home-screen icon
 */
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wordmarkPath = path.join(root, "src/assets/brand/wordmark.svg");
const publicDir = path.join(root, "public");

const PAPER = "#f5f1e8";
const INK = "#24211c";

function squareSvg(wordmark, size) {
	const pad = Math.round(size * 0.08);
	const inner = size - pad * 2;
	const view = wordmark.match(/viewBox="([^"]+)"/)?.[1];
	if (!view) {
		throw new Error("wordmark.svg is missing a viewBox");
	}
	const paths = [...wordmark.matchAll(/<path d="([^"]+)"\/>/g)].map(
		(match) => match[1],
	);
	if (paths.length === 0) {
		throw new Error("wordmark.svg has no outlined paths");
	}
	const [vbX, vbY, vbW, vbH] = view.split(/\s+/).map(Number);
	const scale = Math.min(inner / vbW, inner / vbH);
	const drawW = vbW * scale;
	const drawH = vbH * scale;
	const tx = (size - drawW) / 2;
	const ty = (size - drawH) / 2;
	return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${PAPER}"/>
  <g fill="${INK}" transform="translate(${tx.toFixed(3)} ${ty.toFixed(3)}) scale(${scale.toFixed(6)}) translate(${(-vbX).toFixed(2)} ${(-vbY).toFixed(2)})">
    ${paths.map((d) => `<path d="${d}"/>`).join("\n    ")}
  </g>
</svg>
`;
}

function pngIco(images) {
	const count = images.length;
	const headerSize = 6 + count * 16;
	let offset = headerSize;
	const entries = images.map((image) => {
		const entry = { ...image, offset };
		offset += image.png.length;
		return entry;
	});
	const buf = Buffer.alloc(offset);
	buf.writeUInt16LE(0, 0);
	buf.writeUInt16LE(1, 2);
	buf.writeUInt16LE(count, 4);
	entries.forEach((entry, index) => {
		const at = 6 + index * 16;
		buf.writeUInt8(entry.size >= 256 ? 0 : entry.size, at);
		buf.writeUInt8(entry.size >= 256 ? 0 : entry.size, at + 1);
		buf.writeUInt8(0, at + 2);
		buf.writeUInt8(0, at + 3);
		buf.writeUInt16LE(1, at + 4);
		buf.writeUInt16LE(32, at + 6);
		buf.writeUInt32LE(entry.png.length, at + 8);
		buf.writeUInt32LE(entry.offset, at + 12);
		entry.png.copy(buf, entry.offset);
	});
	return buf;
}

async function renderPng(svg, size) {
	return sharp(Buffer.from(svg))
		.resize(size, size)
		.png({ compressionLevel: 9, effort: 10 })
		.toBuffer();
}

const wordmark = await readFile(wordmarkPath, "utf8");
await mkdir(publicDir, { recursive: true });

const svgIcon = squareSvg(wordmark, 48);
await writeFile(path.join(publicDir, "favicon.svg"), svgIcon);

const png16 = await renderPng(svgIcon, 16);
const png32 = await renderPng(svgIcon, 32);
const png48 = await renderPng(svgIcon, 48);
await writeFile(path.join(publicDir, "favicon.png"), png48);
await writeFile(
	path.join(publicDir, "favicon.ico"),
	pngIco([
		{ size: 16, png: png16 },
		{ size: 32, png: png32 },
		{ size: 48, png: png48 },
	]),
);

const apple = await renderPng(squareSvg(wordmark, 180), 180);
await writeFile(path.join(publicDir, "apple-touch-icon.png"), apple);

for (const name of [
	"favicon.svg",
	"favicon.png",
	"favicon.ico",
	"apple-touch-icon.png",
]) {
	const file = path.join(publicDir, name);
	const info = await stat(file);
	console.log(`wrote public/${name} (${info.size} bytes)`);
}
