import rehypeShikiFromHighlighter from "@shikijs/rehype/core";
import type { Element, Root } from "hast";
import { visit } from "unist-util-visit";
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
 * Shiki は `language-*` を出さないので、原稿の言語を `code` に付け直す。
 * Markdown 版（worker/html-to-markdown.ts）がこのクラスからフェンスの言語を読む。
 */
export async function highlightBlogCode(
	tree: Root,
	file: VFile,
): Promise<void> {
	const languages = collectFenceLanguages(tree);
	const shiki = rehypeShikiFromHighlighter(await sharedShikiHighlighter(), {
		theme: BLOG_SHIKI_THEME,
		fallbackLanguage: "text",
		transformers: [transformerSlideHighlight({ flattenSteps: true })],
	});
	await shiki(tree, file, () => {});
	rehypeShikiToClasses()(tree);
	restoreFenceLanguages(tree, languages);
}

const LANGUAGE_PREFIX = "language-";

/** Shiki の hast は `class`（文字列）、remark-rehype は `className`（配列）を使う。両方読む。 */
function classList(node: Element): string[] {
	return [node.properties?.className, node.properties?.class]
		.flatMap((value) => {
			if (Array.isArray(value)) {
				return value.map(String);
			}
			return typeof value === "string" ? value.split(/\s+/) : [];
		})
		.filter(Boolean);
}

function fenceCode(pre: Element): Element | undefined {
	return pre.children.find(
		(child): child is Element =>
			child.type === "element" && child.tagName === "code",
	);
}

/** Shiki に渡す前の `pre > code.language-*` の言語を、文書順に集める。 */
function collectFenceLanguages(tree: Root): string[] {
	const languages: string[] = [];
	visit(tree, "element", (node: Element) => {
		if (node.tagName !== "pre") {
			return;
		}
		const code = fenceCode(node);
		const language = code
			? classList(code).find((name) => name.startsWith(LANGUAGE_PREFIX))
			: undefined;
		if (language) {
			languages.push(language);
		}
	});
	return languages;
}

/**
 * Shiki の出した `pre.shiki` に、集めた言語を文書順に戻す。
 * 言語付きのフェンスだけが Shiki を通り、言語なしのフェンスは `pre.shiki` にならないので順番がずれない。
 */
function restoreFenceLanguages(tree: Root, languages: string[]): void {
	let index = 0;
	visit(tree, "element", (node: Element) => {
		if (node.tagName !== "pre" || !classList(node).includes("shiki")) {
			return;
		}
		const language = languages[index];
		index += 1;
		const code = fenceCode(node);
		if (!language || !code || classList(code).includes(language)) {
			return;
		}
		code.properties.className = [...classList(code), language];
		delete code.properties.class;
	});
}
