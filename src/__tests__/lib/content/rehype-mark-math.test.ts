import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { VFile } from "vfile";
import { describe, expect, it } from "vitest";

import { HAS_MATH_KEY, rehypeMarkMath } from "@/lib/content/rehype-mark-math";

async function frontmatterOf(markdown: string) {
	const file = new VFile({
		path: "/repo/src/content/blog/demo.mdx",
		value: markdown,
	});
	await unified()
		.use(remarkParse)
		.use(remarkMath)
		.use(remarkRehype)
		.use(rehypeKatex, { strict: "ignore" })
		.use(rehypeMarkMath)
		.use(rehypeStringify)
		.process(file);
	return (file.data as { astro?: { frontmatter?: Record<string, unknown> } })
		.astro?.frontmatter;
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

	it("does not flag a single dollar amount", async () => {
		expect(
			(await frontmatterOf("- Claude Pro ($20)\n- Cursor Pro+ ($60)\n"))?.[
				HAS_MATH_KEY
			],
		).toBeUndefined();
	});
});
