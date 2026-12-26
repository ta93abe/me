import rehypeShikiFromHighlighter from "@shikijs/rehype/core";
import type { Root } from "hast";
import type { VFile } from "vfile";

import { transformerSlideHighlight } from "../slides/parser/highlight.ts";
import { rehypeShikiToClasses } from "../slides/parser/shiki-classes.ts";
import { sharedShikiHighlighter } from "./shiki-highlighter.ts";

/** ブログのコード地は常に暗い（`--code-bg`）ので min-dark 固定。 */
export const BLOG_SHIKI_THEME = "min-dark";

/**
 * ブログなどスライド以外の MDX のコードを、スライドと同じ Shiki でハイライトする（TA-2760）。
 * インライン style はクラスに移す（ADR-0011。CSP を緩めない）。
 * `{2-4}` は行ハイライト。`{1|3-4}` はクリックがないので全部の行を強調にする。
 * 言語なしのフェンスは触らない。未知の言語は text（色なし）に落とす。
 */
export async function highlightBlogCode(
	tree: Root,
	file: VFile,
): Promise<void> {
	const shiki = rehypeShikiFromHighlighter(await sharedShikiHighlighter(), {
		theme: BLOG_SHIKI_THEME,
		fallbackLanguage: "text",
		transformers: [transformerSlideHighlight({ flattenSteps: true })],
	});
	await shiki(tree, file, () => {});
	rehypeShikiToClasses()(tree);
}
