import type { Root } from "hast";
import type { VFile } from "vfile";

import { isSlideDeckFile } from "../slides/mdx/allowlist.ts";
import { highlightSlideCode } from "../slides/mdx/rehype-slide-code.ts";
import { highlightBlogCode } from "./rehype-blog-code.ts";

/**
 * コードハイライトの振り分け。`markdown.syntaxHighlight` は false にしてここで決める。
 * - スライド（`src/slides/decks/*.mdx`）: Shiki をクラス化（デッキの theme に追従）
 * - それ以外（ブログなど）: 同じ Shiki を min-dark 固定でクラス化（TA-2760。以前は Prism）
 */
export function rehypeCodeHighlight() {
	return async (tree: Root, file: VFile) => {
		if (isSlideDeckFile(file.path)) {
			await highlightSlideCode(tree, file);
			return;
		}
		await highlightBlogCode(tree, file);
	};
}
