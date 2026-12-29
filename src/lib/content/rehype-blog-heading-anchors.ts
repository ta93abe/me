import { rehypeHeadingIds } from "@astrojs/markdown-remark";
import type { Element, Root } from "hast";
import { visit } from "unist-util-visit";
import type { VFile } from "vfile";

const BLOG_DIR = /[\\/]src[\\/]content[\\/]blog[\\/]/;
const ANCHOR_TAGS = new Set(["h2", "h3"]);

export const HEADING_ANCHOR_CLASS = "heading-anchor";

/**
 * ブログ記事（`src/content/blog/`）の h2 / h3 に、共有できる `#` リンクを付ける（TA-2762）。
 * Astro の rehypeHeadingIds はユーザープラグインの後に走るので、ここで先に id を振る
 * （Astro 側は既存の id をそのまま使い、`headings` の slug も一致する）。
 * リンクは中身を空にして `#` を CSS で出す。見出しの text（目次・`headings`）に `#` が混ざらない。
 * マウスでアドレスを取るための補助なので、支援技術とキーボードからは隠す
 * （見出しの読み上げ名を変えない。キーボードでは目次から飛べる）。
 */
type HeadingIdsTransformer = (tree: Root, file: VFile) => void;

export function rehypeBlogHeadingAnchors() {
	// unified の Transformer 型は next 引数と undefined を含むが、中身は同期で 2 引数だけ使う
	const assignIds = rehypeHeadingIds() as unknown as HeadingIdsTransformer;
	return (tree: Root, file: VFile) => {
		if (!file.path || !BLOG_DIR.test(file.path)) {
			return;
		}
		assignIds(tree, file);
		visit(tree, "element", (node: Element) => {
			if (!ANCHOR_TAGS.has(node.tagName)) {
				return;
			}
			const id = node.properties?.id;
			if (typeof id !== "string" || id === "") {
				return;
			}
			node.children.push({
				type: "element",
				tagName: "a",
				properties: {
					className: [HEADING_ANCHOR_CLASS],
					href: `#${id}`,
					ariaHidden: "true",
					tabIndex: -1,
				},
				children: [],
			});
		});
	};
}
