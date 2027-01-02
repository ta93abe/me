import wordmarkSvg from "../assets/brand/wordmark.svg?raw";

/** Ink bounds of the outlined header wordmark, in SVG viewBox units. */
export const WORDMARK_VIEWBOX = {
	width: 7948.24,
	height: 1534.06,
} as const;

export const WORDMARK_ASPECT = WORDMARK_VIEWBOX.width / WORDMARK_VIEWBOX.height;

export function wordmarkSvgMarkup(fill: string): string {
	return wordmarkSvg.replace('fill="currentColor"', `fill="${fill}"`);
}

export function wordmarkImage(
	fill: string,
	heightPx: number,
): { src: string; width: number; height: number } {
	const height = heightPx;
	const width = Math.round(height * WORDMARK_ASPECT);
	const svg = wordmarkSvgMarkup(fill).replace(
		"<svg ",
		`<svg width="${width}" height="${height}" `,
	);
	return {
		src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
		width,
		height,
	};
}
