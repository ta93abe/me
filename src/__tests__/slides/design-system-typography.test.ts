import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const designSystemDir = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../slides/design-system",
);

describe("slide design-system typography tokens", () => {
	it("aligns font stacks with site utilities and scales display/section/body", async () => {
		const tokens = await readFile(
			path.join(designSystemDir, "tokens.css"),
			"utf8",
		);
		const typography = await readFile(
			path.join(designSystemDir, "typography.css"),
			"utf8",
		);

		expect(tokens).toContain('"Shippori Mincho"');
		expect(tokens).toContain("--font-display:");
		expect(tokens).toContain('"Inter"');
		expect(tokens).toContain("--font-body:");
		expect(tokens).toMatch(/--fs-display:/);
		expect(tokens).toMatch(/--fs-section:/);
		expect(tokens).toMatch(/--fs-body:/);
		expect(tokens).toMatch(/--fs-quote:/);
		expect(tokens).toMatch(/--measure-quote:/);

		expect(typography).toContain("font-family: var(--font-body)");
		expect(typography).toContain("font-family: var(--font-display)");
		expect(tokens).toContain("--color-code-gutter:");
		expect(tokens).toContain("--code-show-gutter:");
		expect(tokens).not.toMatch(/@fontsource\//);
		const fonts = await readFile(
			path.join(designSystemDir, "fonts.css"),
			"utf8",
		);
		expect(fonts).toContain("@fontsource/shippori-mincho/japanese-500.css");
		expect(fonts).toContain("@fontsource/inter/latin-400.css");
		expect(fonts).not.toMatch(/@fontsource\/[^"' ]+\/\d{3}\.css/);
		expect(typography).toContain("pre.shiki .line::before");
		expect(typography).toContain(".no-line-gutter");
	});
});
