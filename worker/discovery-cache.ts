import { isHead } from "./http-utils.ts";

export const DISCOVERY_CACHE_CONTROL =
	"public, max-age=300, s-maxage=300, stale-while-revalidate=86400";

export async function sha256Hex(value: string): Promise<string> {
	const bytes = new TextEncoder().encode(value);
	const digest = await crypto.subtle.digest("SHA-256", bytes);
	return [...new Uint8Array(digest)]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("");
}

export async function sha256Digest(value: string): Promise<string> {
	return `sha256:${await sha256Hex(value)}`;
}

export function etagFromHex(hex: string): string {
	return `"${hex}"`;
}

export function ifNoneMatchHits(header: string | null, etag: string): boolean {
	if (!header) {
		return false;
	}

	const expected = stripWeak(etag);
	for (const token of header.split(",")) {
		const candidate = token.trim();
		if (!candidate) {
			continue;
		}
		if (candidate === "*") {
			return true;
		}
		if (stripWeak(candidate) === expected) {
			return true;
		}
	}

	return false;
}

export function discoveryResponseWithEtag(
	request: Request,
	body: string,
	contentType: string,
	etag: string,
	init: ResponseInit = {},
): Response {
	const headers = new Headers(init.headers);
	if (!headers.has("Cache-Control")) {
		headers.set("Cache-Control", DISCOVERY_CACHE_CONTROL);
	}
	headers.set("ETag", etag);

	if (ifNoneMatchHits(request.headers.get("If-None-Match"), etag)) {
		headers.delete("Content-Type");
		return new Response(null, {
			status: 304,
			headers,
		});
	}

	headers.set("Content-Type", contentType);
	return new Response(isHead(request) ? null : body, {
		...init,
		headers,
	});
}

export async function discoveryResponse(
	request: Request,
	body: string,
	contentType: string,
	init: ResponseInit = {},
): Promise<Response> {
	const etag = etagFromHex(await sha256Hex(body));
	return discoveryResponseWithEtag(request, body, contentType, etag, init);
}

/**
 * Lazily memoize the immutable body + ETag hash for static discovery documents
 * so repeat requests skip `JSON.stringify` and WebCrypto SHA-256.
 */
export function createStaticDiscoveryResponder(
	loadBody: () => string | Promise<string>,
	contentType: string,
): (request: Request, init?: ResponseInit) => Promise<Response> {
	let cached: Promise<{ body: string; etag: string }> | undefined;

	const resolve = (): Promise<{ body: string; etag: string }> => {
		if (!cached) {
			cached = Promise.resolve(loadBody())
				.then(async (body) => ({
					body,
					etag: etagFromHex(await sha256Hex(body)),
				}))
				.catch((error) => {
					cached = undefined;
					throw error;
				});
		}
		return cached;
	};

	return async (request: Request, init: ResponseInit = {}) => {
		const { body, etag } = await resolve();
		return discoveryResponseWithEtag(request, body, contentType, etag, init);
	};
}

function stripWeak(tag: string): string {
	const trimmed = tag.trim();
	if (trimmed.startsWith("W/") || trimmed.startsWith("w/")) {
		return trimmed.slice(2).trim();
	}
	return trimmed;
}
