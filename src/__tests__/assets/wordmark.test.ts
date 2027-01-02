import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { wordmarkImage, WORDMARK_ASPECT } from "@/utils/wordmark";

const root = process.cwd();

describe("header wordmark", () => {
	it("outlines ta93abe instead of leaving live text", () => {
		const svg = readFileSync(
			join(root, "src/assets/brand/wordmark.svg"),
			"utf8",
		);
		expect(svg).toContain("<path ");
		expect(svg).not.toContain("<text");
		expect(svg).toContain('fill="currentColor"');
		expect(WORDMARK_ASPECT).toBeGreaterThan(4);
	});

	it("builds a filled data URI for OG cards", () => {
		const image = wordmarkImage("#24211c", 22);
		expect(image.height).toBe(22);
		expect(image.width).toBeGreaterThan(image.height);
		expect(image.src.startsWith("data:image/svg+xml")).toBe(true);
		expect(decodeURIComponent(image.src)).toContain('fill="#24211c"');
	});

	it("uses the outlined mark in the header logo", () => {
		const logo = readFileSync(join(root, "src/components/Logo.astro"), "utf8");
		expect(logo).toContain("wordmark.svg?raw");
		expect(logo).toContain("ta93abe");
	});
});
