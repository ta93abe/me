import rehypeShikiFromHighlighter from "@shikijs/rehype/core";
import type { Root } from "hast";
import type { VFile } from "vfile";

import { sharedShikiHighlighter } from "../../utils/shiki-highlighter.ts";
import { transformerSlideHighlight } from "../parser/highlight.ts";
import { rehypeShikiToClasses } from "../parser/shiki-classes.ts";

type AstroData = { astro?: { frontmatter?: Record<string, unknown> } };

/**
 * デッキのコードを Shiki でハイライトし、インライン style をクラスに移す（ADR-0011。CSP を緩めない）。
 * 行ハイライト `{2-4}` / `{1|3-4}` は transformerSlideHighlight が付ける。
 */
export async function highlightSlideCode(
	tree: Root,
	file: VFile,
): Promise<void> {
	const theme =
		(file.data as AstroData).astro?.frontmatter?.theme === "light"
			? "min-light"
			: "min-dark";
	const shiki = rehypeShikiFromHighlighter(await sharedShikiHighlighter(), {
		theme,
		fallbackLanguage: "javascript",
		transformers: [transformerSlideHighlight()],
	});
	await shiki(tree, file, () => {});
	rehypeShikiToClasses()(tree);
}
