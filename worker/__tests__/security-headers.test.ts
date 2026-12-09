import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
	SECURITY_HEADERS,
	STRICT_TRANSPORT_SECURITY,
	applyBaselineSecurityHeaders,
	withBaselineSecurityHeaders,
} from "../security-headers.ts";
import { CONTENT_SIGNAL } from "../site-constants.ts";

describe("STRICT_TRANSPORT_SECURITY", () => {
	it("uses a one-year max-age without preload", () => {
		expect(STRICT_TRANSPORT_SECURITY).toMatch(/^max-age=31536000/);
		expect(STRICT_TRANSPORT_SECURITY).toContain("includeSubDomains");
		expect(STRICT_TRANSPORT_SECURITY.toLowerCase()).not.toContain("preload");
	});
});

describe("SECURITY_HEADERS", () => {
	it("includes HSTS alongside the worker baseline", () => {
		expect(SECURITY_HEADERS["Strict-Transport-Security"]).toBe(
			STRICT_TRANSPORT_SECURITY,
		);
		expect(SECURITY_HEADERS["X-Frame-Options"]).toBe("DENY");
	});
});

describe("applyBaselineSecurityHeaders", () => {
	it("adds HSTS without replacing an existing HTML CSP", () => {
		const headers = new Headers({
			"Content-Security-Policy": "default-src 'self'",
		});
		applyBaselineSecurityHeaders(headers);
		expect(headers.get("Strict-Transport-Security")).toBe(
			STRICT_TRANSPORT_SECURITY,
		);
		expect(headers.get("Content-Security-Policy")).toBe("default-src 'self'");
	});

	it("wraps SSR-style responses that only had CSP", async () => {
		const wrapped = withBaselineSecurityHeaders(
			new Response("<html></html>", {
				headers: {
					"Content-Type": "text/html; charset=utf-8",
					"Content-Security-Policy": "default-src 'self'",
				},
			}),
		);
		expect(wrapped.headers.get("Strict-Transport-Security")).toBe(
			STRICT_TRANSPORT_SECURITY,
		);
		expect(await wrapped.text()).toBe("<html></html>");
	});

	it("does not stamp default-src 'none' CSP onto 304 Not Modified responses", () => {
		const wrapped = withBaselineSecurityHeaders(
			new Response(null, {
				status: 304,
				headers: { ETag: '"abc"' },
			}),
		);
		expect(wrapped.status).toBe(304);
		expect(wrapped.headers.get("Content-Security-Policy")).toBeNull();
		expect(wrapped.headers.get("Strict-Transport-Security")).toBe(
			STRICT_TRANSPORT_SECURITY,
		);
		expect(wrapped.headers.get("X-Content-Type-Options")).toBe("nosniff");
	});

	it("stays aligned with public/_headers for non-CSP baseline headers and Content-Signal", () => {
		const file = readFileSync("public/_headers", "utf8");
		const parsed = new Map<string, string>();
		for (const rawLine of file.split("\n")) {
			const line = rawLine.trim();
			if (!line || line.startsWith("#") || line === "/*") {
				continue;
			}
			const colon = line.indexOf(":");
			if (colon > 0) {
				parsed.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
			}
		}

		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			if (name === "Content-Security-Policy") {
				continue;
			}
			expect(parsed.get(name), `public/_headers ${name}`).toBe(value);
		}
		expect(parsed.get("Content-Signal")).toBe(CONTENT_SIGNAL);
	});
});
