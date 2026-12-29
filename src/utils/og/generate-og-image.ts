import { Resvg } from "@resvg/resvg-js";
import type { ReactNode } from "react";
import satori from "satori";

import {
	buildOgCardElement,
	OG_HEIGHT,
	OG_WIDTH,
	type OgCardOptions,
	type OgImageType,
} from "./card";
import { loadOgFonts, OG_FONT_FAMILY_JP } from "./font";
import { buildSlidesCoverOgElement } from "./slides-cover";

export type { OgImageType };

function buildOgElement(options: OgCardOptions) {
	if (options.layout === "slides-cover") {
		return buildSlidesCoverOgElement({
			title: options.title,
			sublabel: options.subtitle ?? "Slides",
			event: options.event,
			siteName: options.siteName,
			hostname: options.hostname,
		});
	}
	return buildOgCardElement(options);
}

export async function generateOgImage(
	options: OgCardOptions,
): Promise<Uint8Array> {
	const fonts = await loadOgFonts();
	const jpFonts = fonts.filter((font) => font.name === OG_FONT_FAMILY_JP);

	const svg = await satori(buildOgElement(options) as ReactNode, {
		width: OG_WIDTH,
		height: OG_HEIGHT,
		fonts: [
			...fonts,
			// slides-cover など "Noto Sans JP" 指定のテンプレートでも日本語グリフを確実に描画
			...jpFonts.map((font) => ({
				...font,
				name: "Noto Sans JP",
			})),
		],
	});

	const resvg = new Resvg(svg, {
		fitTo: {
			mode: "width",
			value: OG_WIDTH,
		},
	});

	const pngData = resvg.render();
	return pngData.asPng();
}
