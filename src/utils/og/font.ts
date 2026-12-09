import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

export interface OgFontFace {
	readonly name: string;
	readonly data: ArrayBuffer;
	readonly weight: 400 | 700;
	readonly style: "normal";
}

const require = createRequire(import.meta.url);

export const OG_FONT_FAMILY_JP = "Shippori Mincho JP";
export const OG_FONT_FAMILY_LATIN = "Shippori Mincho Latin";
export const OG_FONT_STACK = `${OG_FONT_FAMILY_JP}, ${OG_FONT_FAMILY_LATIN}`;

const FONT_SPECS: ReadonlyArray<{
	readonly name: string;
	readonly pkgPath: string;
	readonly weight: 400 | 700;
}> = [
	{
		name: OG_FONT_FAMILY_JP,
		pkgPath:
			"@fontsource/shippori-mincho/files/shippori-mincho-japanese-400-normal.woff",
		weight: 400,
	},
	{
		name: OG_FONT_FAMILY_LATIN,
		pkgPath:
			"@fontsource/shippori-mincho/files/shippori-mincho-latin-400-normal.woff",
		weight: 400,
	},
	{
		name: OG_FONT_FAMILY_JP,
		pkgPath:
			"@fontsource/shippori-mincho/files/shippori-mincho-japanese-700-normal.woff",
		weight: 700,
	},
	{
		name: OG_FONT_FAMILY_LATIN,
		pkgPath:
			"@fontsource/shippori-mincho/files/shippori-mincho-latin-700-normal.woff",
		weight: 700,
	},
];

let fontsCache: OgFontFace[] | null = null;
let fontsPromise: Promise<OgFontFace[]> | null = null;

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
	const copy = new Uint8Array(buffer.byteLength);
	copy.set(buffer);
	return copy.buffer;
}

export async function loadOgFonts(): Promise<OgFontFace[]> {
	if (fontsCache) {
		return fontsCache;
	}
	if (fontsPromise) {
		return fontsPromise;
	}

	fontsPromise = (async () => {
		const loaded = await Promise.all(
			FONT_SPECS.map(async ({ name, pkgPath, weight }) => {
				const resolved = require.resolve(pkgPath);
				const buf = await readFile(resolved);
				const data = toArrayBuffer(buf);
				return {
					name,
					data,
					weight,
					style: "normal" as const,
				};
			}),
		);
		fontsCache = loaded;
		return loaded;
	})();

	try {
		return await fontsPromise;
	} catch (error) {
		fontsPromise = null;
		throw error;
	}
}
