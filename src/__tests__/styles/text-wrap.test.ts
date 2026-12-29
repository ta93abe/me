import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const srcDir = join(dirname(fileURLToPath(import.meta.url)), "../..");

function readSrc(relativePath: string): string {
	return readFileSync(join(srcDir, relativePath), "utf8");
}

const css = readSrc("styles/global.css");
const proseCss = readSrc("styles/prose.css");
const slideTypography = readSrc("slides/design-system/typography.css");

function declarations(selector: string): string {
	const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return (
		css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? ""
	);
}

describe("text-wrap (TA-2532)", () => {
	it("balances site headings, card titles, and lead copy", () => {
		expect(
			declarations("h1,\nh2,\nh3,\n.featured-works-title,\n.talks-list-title"),
		).toContain("text-wrap: balance");
		expect(
			proseCss.match(
				/(?:^|\n)\.prose \.embed-card-title,\n\.prose \.youtube-embed-title\s*\{([^}]*)\}/,
			)?.[1] ?? "",
		).toContain("text-wrap: balance");
		expect(
			declarations(
				"main header p,\n.home-hero-tagline,\n.home-manifesto-lede,\n.talk-card-excerpt,\n.featured-works-excerpt,\n.talks-list-excerpt,\n.slide-deck-card-description",
			),
		).toContain("text-wrap: balance");
		expect(
			proseCss.match(
				/(?:^|\n)\.prose h1,\n\.prose h2,\n\.prose h3,\n\.prose h4\s*\{([^}]*)\}/,
			)?.[1] ?? "",
		).toContain("text-wrap: balance");
	});

	it("uses pretty wrapping on prose paragraphs", () => {
		expect(
			proseCss.match(/(?:^|\n)\.prose p\s*\{([^}]*)\}/)?.[1] ?? "",
		).toContain("text-wrap: pretty");
	});

	it("keeps slide headings balanced", () => {
		expect(slideTypography).toMatch(/text-wrap:\s*balance/);
	});

	it("does not apply word-break: auto-phrase (Limited availability)", () => {
		const property = /^\s*word-break:\s*auto-phrase\b/m;
		expect(css).not.toMatch(property);
		expect(proseCss).not.toMatch(property);
		expect(slideTypography).not.toMatch(property);
		expect(readSrc("pages/gadgets/[slug].astro")).not.toMatch(property);
	});
});
