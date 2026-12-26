import type { Element, Root } from "hast";
import { EXIT, visit } from "unist-util-visit";
import type { VFile } from "vfile";

type AstroData = { astro?: { frontmatter?: Record<string, unknown> } };

/** remarkPluginFrontmatter に立てるフラグ名（TA-2763）。 */
export const HAS_MATH_KEY = "hasMath";

function isKatex(node: Element): boolean {
	const className = node.properties?.className;
	return Array.isArray(className) && className.includes("katex");
}

/**
 * rehypeKatex の出力があれば `remarkPluginFrontmatter.hasMath = true` を立てる（TA-2763）。
 * ブログ記事はこれを見て、数式のある記事だけ KaTeX の CSS を読む。
 */
export function rehypeMarkMath() {
	return (tree: Root, file: VFile) => {
		let found = false;
		visit(tree, "element", (node: Element) => {
			if (isKatex(node)) {
				found = true;
				return EXIT;
			}
		});
		if (!found) {
			return;
		}
		const data = file.data as AstroData;
		data.astro ??= {};
		data.astro.frontmatter ??= {};
		data.astro.frontmatter[HAS_MATH_KEY] = true;
	};
}
