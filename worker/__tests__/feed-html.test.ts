import { describe, expect, it } from "vitest";

import { renderFeedHtml, sanitizeFeedHtml } from "../content/feed-html.ts";

describe("sanitizeFeedHtml", () => {
	it("drops script tags and javascript URLs", () => {
		const html = sanitizeFeedHtml(
			`<p><a href="javascript:alert(1)">x</a></p><script>alert(1)</script>`,
		);
		expect(html).not.toContain("<script>");
		expect(html).not.toContain("javascript:");
		expect(html).toContain("<p>");
	});

	it("drops obfuscated javascript URLs and mixed-case attributes", () => {
		const html = sanitizeFeedHtml(
			`<p><a HREF="java&#115;cript:alert(1)">x</a><img SRC="&#106;avascript:alert(1)" /></p>`,
		);
		expect(html.toLowerCase()).not.toContain("javascript");
		expect(html).not.toMatch(/href=/i);
		expect(html).not.toMatch(/src=/i);
	});

	it("does not crash on out-of-range numeric entities", () => {
		const html = sanitizeFeedHtml(
			`<p><a href="&#99999999https://ta93abe.com">ok</a><a href="&#x110000;javascript:alert(1)">bad</a></p>`,
		);
		expect(html).toContain('href="&#99999999https://ta93abe.com"');
		expect(html).not.toContain("javascript:alert");
	});

	it("blocks dangerous data URLs and unsafe tags while keeping safe URLs", () => {
		const html = sanitizeFeedHtml(
			[
				`<p><a href="https://ta93abe.com/blog/">safe</a>`,
				`<a href="mailto:test@example.com">mail</a>`,
				`<a href="/about/">rel</a>`,
				`<img src="data:image/png;base64,AAAA" alt="ok">`,
				`<img src="data:image/svg+xml,<svg onload=alert(1)>" alt="bad">`,
				`<a href="data:application/xhtml+xml,evil">bad</a>`,
				`<div srcdoc="<script>alert(1)</script>" background="javascript:alert(1)">text</div></p>`,
				`<svg><animate onbegin="alert(1)"></animate></svg>`,
				`<base href="https://evil.example/">`,
				`<form action="https://evil.example/"><input name="pw"></form>`,
			].join(""),
		);
		expect(html).toContain('href="https://ta93abe.com/blog/"');
		expect(html).toContain('href="mailto:test@example.com"');
		expect(html).toContain('href="/about/"');
		expect(html).toContain("data:image/png;base64,AAAA");
		expect(html).not.toContain("image/svg+xml");
		expect(html).not.toContain("xhtml+xml");
		expect(html).not.toContain("srcdoc");
		expect(html).not.toContain("background=");
		expect(html).not.toContain("<svg");
		expect(html).not.toContain("<base");
		expect(html).not.toContain("<form");
		expect(html).not.toContain("<input");
	});
});

describe("renderFeedHtml", () => {
	it("keeps headings and lists from markdown", () => {
		const html = renderFeedHtml("## 課金スタック\n\n- Cursor\n");
		expect(html).toContain("<h2>課金スタック</h2>");
		expect(html).toContain("<li>Cursor</li>");
	});
});
