import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const srcDir = join(dirname(fileURLToPath(import.meta.url)), "../..");

function readSrc(relativePath: string): string {
	return readFileSync(join(srcDir, relativePath), "utf8");
}

describe("frontend accessibility and layout regressions", () => {
	it("keeps the skip link fixed above the header and #main-content focusable", () => {
		const layout = readSrc("layouts/Layout.astro");
		expect(layout).toContain('content="width=device-width, initial-scale=1"');
		expect(layout).toMatch(/id="main-content"[\s\S]*?tabindex="-1"/);
		expect(layout).toMatch(/\.skip-link\s*\{[^}]*position:\s*fixed;/s);
		expect(layout).toMatch(/\.skip-link\s*\{[^}]*z-index:\s*60;/s);
	});

	it("keeps the SlideDeck presenter timer quiet and dialog accessible", () => {
		const deck = readSrc("layouts/SlideDeck.astro");
		expect(deck).toMatch(/data-presenter[\s\S]*?aria-label="発表者ビュー"/);
		expect(deck).toMatch(/data-presenter-timer[\s\S]*?role="timer"/);
		expect(deck).not.toMatch(/data-presenter-timer[^>]*aria-live="polite"/);
		expect(deck).toMatch(
			/<dialog[\s\S]*?data-help[\s\S]*?aria-labelledby="player-help-title"/,
		);
		expect(deck).toContain('<form method="dialog">');
	});

	it("keeps BackToTop out of tab order while hidden and honors reduced motion", () => {
		const backToTop = readSrc("components/ui/BackToTop.astro");
		expect(backToTop).toContain('type="button"');
		expect(backToTop).toContain('aria-hidden="true"');
		expect(backToTop).toContain("invisible");
		expect(backToTop).toContain("backToTopBtn.blur()");
		expect(backToTop).toContain("prefers-reduced-motion: reduce");
	});

	it("keeps 404 drift overlays fixed so translate3d never creates scroll jitter", () => {
		const css = readSrc("styles/not-found-playground.css");
		expect(css).toMatch(/\.nf-shell::before\s*\{[^}]*position:\s*fixed;/s);
		expect(css).toMatch(/\.nf-shell::after\s*\{[^}]*position:\s*fixed;/s);
	});

	it("uses strict-origin-when-cross-origin and restores focus on YouTube lazy embeds", () => {
		const blogPost = readSrc("pages/blog/[id].astro");
		expect(blogPost).toContain(
			'iframe.referrerPolicy = "strict-origin-when-cross-origin"',
		);
		expect(blogPost).not.toContain('iframe.referrerPolicy = "no-referrer"');
		expect(blogPost).toContain("iframe.focus()");
	});

	it("excludes home and 404 from the paper-grain blend overlays", () => {
		const css = readSrc("styles/global.css");
		expect(css).toContain(
			'body:not(.lock-viewport):not([data-theme="home"]):not(:has(.nf-shell))::before',
		);
		expect(css).toContain(
			'body:not(.lock-viewport):not([data-theme="home"]):not(:has(.nf-shell))::after',
		);
	});

	it("prioritizes above-the-fold gadget thumbnails and detail images", () => {
		const thumb = readSrc("components/gadgets/GadgetThumb.astro");
		const listing = readSrc("pages/gadgets/index.astro");
		const detail = readSrc("pages/gadgets/[slug].astro");
		expect(thumb).toContain('loading={priority ? "eager" : "lazy"}');
		expect(thumb).toContain('fetchpriority={priority ? "high" : undefined}');
		expect(listing).toContain("priority={index < 4}");
		expect(detail).toContain('size="detail" priority');
	});
});
