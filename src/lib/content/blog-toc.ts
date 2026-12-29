import type { MarkdownHeading } from "astro";

/** 目次に出す最小の h2 の数（TA-2762）。これ未満の短い記事には出さない。 */
export const TOC_MIN_H2 = 3;

export type TocItem = {
	slug: string;
	text: string;
	children: { slug: string; text: string }[];
};

/**
 * `render(entry)` の headings から、h2 とその下の h3 の目次を作る。
 * h2 が TOC_MIN_H2 未満なら空配列（目次を出さない）。h2 より前の h3 は捨てる。
 */
export function buildBlogToc(headings: MarkdownHeading[]): TocItem[] {
	const items: TocItem[] = [];
	for (const heading of headings) {
		const text = heading.text.trim();
		if (text === "" || heading.slug === "") {
			continue;
		}
		if (heading.depth === 2) {
			items.push({ slug: heading.slug, text, children: [] });
		} else if (heading.depth === 3) {
			items.at(-1)?.children.push({ slug: heading.slug, text });
		}
	}
	return items.length >= TOC_MIN_H2 ? items : [];
}
