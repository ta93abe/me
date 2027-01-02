import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { VFile } from "vfile";
import { describe, expect, it } from "vitest";

import { rehypeCodeHighlight } from "@/utils/rehype-code-highlight";

import { htmlToAgentMarkdown } from "../../../worker/html-to-markdown.ts";

/** ブログ記事（スライド以外の MDX）として HTML にする。 */
async function compileBlog(markdown: string): Promise<string> {
	const file = new VFile({
		path: "/repo/src/content/blog/demo.mdx",
		value: markdown,
	});
	const result = await unified()
		.use(remarkParse)
		.use(remarkRehype)
		.use(rehypeCodeHighlight)
		.use(rehypeStringify)
		.process(file);
	return String(result);
}

describe("rehypeCodeHighlight for blog posts (TA-2760)", () => {
	it("highlights with Shiki classes and no inline style", async () => {
		const html = await compileBlog("```ts\nconst a = 1;\n```\n");
		expect(html).toContain('class="shiki');
		expect(html).toContain("shiki-fg-");
		expect(html).not.toMatch(/style="/);
		expect(html).not.toContain("token");
	});

	it("marks {2-3} lines as highlighted", async () => {
		const html = await compileBlog(
			"```ts {2-3}\nconst a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\n```\n",
		);
		expect(html).toContain("has-highlight");
		expect(html.match(/line-highlighted/g)).toHaveLength(2);
	});

	it("flattens click steps into static highlights", async () => {
		const html = await compileBlog(
			"```ts {1|3}\nconst a = 1;\nconst b = 2;\nconst c = 3;\n```\n",
		);
		expect(html).not.toContain("has-click-highlight");
		expect(html).not.toContain("data-click-highlight");
		expect(html.match(/line-highlighted/g)).toHaveLength(2);
	});

	it("highlights languages Prism used to miss", async () => {
		for (const lang of ["rust", "toml", "sql", "go"]) {
			const html = await compileBlog(`\`\`\`${lang}\nselect 1\n\`\`\`\n`);
			expect(html, lang).toContain('class="shiki');
		}
	});

	it("leaves fences without a language as plain code", async () => {
		const html = await compileBlog("```\nplain text\n```\n");
		expect(html).toContain("<pre><code>plain text");
	});

	it("falls back to plain text for unknown languages", async () => {
		const html = await compileBlog("```nosuchlang\nfoo bar\n```\n");
		expect(html).not.toMatch(/style="/);
		expect(html).toContain("foo bar");
	});

	it("keeps the fence language as a language-* class for the Markdown view", async () => {
		const html = await compileBlog(
			"```yaml\na: 1\n```\n\n```\nplain\n```\n\n```nosuchlang\nfoo\n```\n",
		);
		expect(html).toMatch(/<code class="[^"]*language-yaml/);
		expect(html).toMatch(/<code class="[^"]*language-nosuchlang/);
		expect(html).toContain("<pre><code>plain");
	});

	it("round-trips the fence language through the Markdown view", async () => {
		const html = await compileBlog("```yaml\na: 1\n```\n");
		const { markdown } = htmlToAgentMarkdown(
			`<html><body><main>${html}</main></body></html>`,
		);
		expect(markdown).toContain("```yaml\na: 1\n```");
	});
});
