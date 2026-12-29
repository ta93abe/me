/**
 * Shared security response headers for Worker-generated bodies and
 * `public/_headers` (keep values aligned).
 *
 * HSTS rollout: see docs/hsts-cloudflare.md
 */
export const STRICT_TRANSPORT_SECURITY = "max-age=31536000; includeSubDomains";

export const SECURITY_HEADERS = {
	"Strict-Transport-Security": STRICT_TRANSPORT_SECURITY,
	"X-Frame-Options": "DENY",
	"X-Content-Type-Options": "nosniff",
	"Referrer-Policy": "strict-origin-when-cross-origin",
	"Permissions-Policy":
		"accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
	"Content-Security-Policy":
		"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
} as const;

/** Fill missing baseline headers; keep Astro / `_headers` CSP and other existing values. */
export function applyBaselineSecurityHeaders(
	headers: Headers,
	options: { skipCsp?: boolean } = {},
): void {
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		if (options.skipCsp && name === "Content-Security-Policy") {
			continue;
		}
		if (!headers.has(name)) {
			headers.set(name, value);
		}
	}
}

export function withBaselineSecurityHeaders(response: Response): Response {
	const headers = new Headers(response.headers);
	// 304 Not Modified merges headers into the cached 200 entry (RFC 9110 §15.4.5).
	// Stamping `default-src 'none'` on a bodiless 304 would overwrite a prerendered
	// HTML page's Astro hash CSP.
	applyBaselineSecurityHeaders(headers, {
		skipCsp: response.status === 304,
	});
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}
