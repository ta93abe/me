import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { VFile } from "vfile";
import { describe, expect, it } from "vitest";

import { rehypeBlogHeadingAnchors } from "@/lib/content/rehype-blog-heading-anchors";

async function compile(markdown: string, path: string): Promise<string> {
	const file = new VFile({ path, value: markdown });
	const result = await unified()
		.use(remarkParse)
		.use(remarkRehype)
		.use(rehypeBlogHeadingAnchors)
		.use(rehypeStringify)
		.process(file);
	return String(result);
}

describe("rehypeBlogHeadingAnchors (TA-2762)", () => {
	it("adds an empty # link to h2 and h3 in blog posts", async () => {
		const html = await compile(
			"## はじめに\n\n### 詳細\n\n#### 小見出し\n",
			"/repo/src/content/blog/demo.mdx",
		);
		expect(html).toContain('<h2 id="はじめに">');
		expect(html).toContain(
			'<a class="heading-anchor" href="#はじめに" aria-hidden="true" tabindex="-1"></a></h2>',
		);
		expect(html).toContain('href="#詳細"');
		expect(html).not.toContain('href="#小見出し"');
	});

	it("keeps duplicate headings unique", async () => {
		const html = await compile(
			"## 同じ\n\n## 同じ\n",
			"/repo/src/content/blog/demo.mdx",
		);
		expect(html).toContain('href="#同じ"');
		expect(html).toContain('href="#同じ-1"');
	});

	it("does nothing outside the blog collection", async () => {
		const html = await compile("## Works\n", "/repo/src/content/works/x.mdx");
		expect(html).not.toContain("heading-anchor");
	});
});
