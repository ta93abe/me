import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { VFile } from "vfile";
import { describe, expect, it } from "vitest";

import { HAS_MATH_KEY, rehypeMarkMath } from "@/lib/content/rehype-mark-math";

async function compileMath(markdown: string) {
	const file = new VFile({
		path: "/repo/src/content/blog/demo.mdx",
		value: markdown,
	});
	const result = await unified()
		.use(remarkParse)
		.use(remarkMath)
		.use(remarkRehype)
		.use(rehypeKatex, { strict: "ignore" })
		.use(rehypeMarkMath)
		.use(rehypeStringify)
		.process(file);
	const frontmatter = (
		file.data as { astro?: { frontmatter?: Record<string, unknown> } }
	).astro?.frontmatter;
	return { html: String(result), frontmatter };
}

async function frontmatterOf(markdown: string) {
	return (await compileMath(markdown)).frontmatter;
}

describe("rehypeMarkMath (TA-2763)", () => {
	it("flags posts with inline math", async () => {
		expect(
			(await frontmatterOf("オイラーの等式は $e^{i\\pi}+1=0$。"))?.[
				HAS_MATH_KEY
			],
		).toBe(true);
	});

	it("flags posts with display math", async () => {
		expect((await frontmatterOf("$$\nx^2\n$$\n"))?.[HAS_MATH_KEY]).toBe(true);
	});

	it("styles the superscript classes emitted by the math renderer", async () => {
		const { html } = await compileMath("$x^2$");
		const sizingClass = html.match(/\b((?:katex-)?sizing)\s/)?.[1];
		expect(sizingClass).toBeDefined();
		const require = createRequire(import.meta.url);
		const css = readFileSync(
			require.resolve("katex/dist/katex.min.css"),
			"utf8",
		);
		expect(css).toContain(`.${sizingClass}.reset-size`);
	});

	it("does not flag a single dollar amount", async () => {
		expect(
			(await frontmatterOf("- Claude Pro ($20)\n- Cursor Pro+ ($60)\n"))?.[
				HAS_MATH_KEY
			],
		).toBeUndefined();
	});
});
