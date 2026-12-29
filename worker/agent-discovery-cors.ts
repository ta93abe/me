import { appendHeaderToken, normalizePathname } from "./http-utils.ts";

const DISCOVERY_CORS_ORIGIN = "*";
const DISCOVERY_CORS_METHODS = "GET, HEAD, OPTIONS";
const AGENT_AUTH_CORS_METHODS = "GET, HEAD, POST, OPTIONS";
const DISCOVERY_CORS_MAX_AGE = "86400";
const MAX_REQUESTED_HEADERS_LENGTH = 512;
const SAFE_HEADER_LIST = /^[A-Za-z0-9!#$%&'*+\-.^_`|~,\s]+$/;

function isAgentAuthPath(path: string): boolean {
	return path === "/agent/auth" || path === "/agent/claim";
}

function isReadOnlyDiscoveryPath(path: string): boolean {
	if (
		path === "/llms.txt" ||
		path === "/llms-full.txt" ||
		path === "/auth.md"
	) {
		return true;
	}
	return path === "/.well-known" || path.startsWith("/.well-known/");
}

function allowedMethodsForPath(path: string): string | null {
	if (isReadOnlyDiscoveryPath(path)) {
		return DISCOVERY_CORS_METHODS;
	}
	if (isAgentAuthPath(path)) {
		return AGENT_AUTH_CORS_METHODS;
	}
	return null;
}

function sanitizeRequestedHeaders(value: string | null): string | null {
	if (!value) {
		return null;
	}
	const trimmed = value.trim();
	if (
		trimmed.length === 0 ||
		trimmed.length > MAX_REQUESTED_HEADERS_LENGTH ||
		!SAFE_HEADER_LIST.test(trimmed)
	) {
		return null;
	}
	return trimmed;
}

function applyAgentDiscoveryCorsHeaders(
	headers: Headers,
	methods: string,
	options: { request?: Request; isPreflight?: boolean } = {},
): void {
	headers.set("Access-Control-Allow-Origin", DISCOVERY_CORS_ORIGIN);
	headers.set("Access-Control-Allow-Methods", methods);
	if (options.isPreflight) {
		headers.set("Access-Control-Max-Age", DISCOVERY_CORS_MAX_AGE);
		const requestedHeaders = sanitizeRequestedHeaders(
			options.request?.headers.get("Access-Control-Request-Headers") ?? null,
		);
		if (requestedHeaders) {
			headers.set("Access-Control-Allow-Headers", requestedHeaders);
		}
		let vary = appendHeaderToken(headers.get("Vary"), "Origin");
		vary = appendHeaderToken(vary, "Access-Control-Request-Method");
		vary = appendHeaderToken(vary, "Access-Control-Request-Headers");
		headers.set("Vary", vary);
	}
}

export function handleAgentDiscoveryPreflight(
	request: Request,
): Response | null {
	if (request.method.toUpperCase() !== "OPTIONS") {
		return null;
	}

	const pathname = normalizePathname(new URL(request.url).pathname);
	const methods = allowedMethodsForPath(pathname);
	if (!methods) {
		return null;
	}

	const headers = new Headers();
	if (isAgentAuthPath(pathname)) {
		headers.set("Allow", AGENT_AUTH_CORS_METHODS);
	}
	applyAgentDiscoveryCorsHeaders(headers, methods, {
		request,
		isPreflight: true,
	});
	return new Response(null, { status: 204, headers });
}

export function withAgentDiscoveryCors(
	request: Request,
	response: Response,
): Response {
	const pathname = normalizePathname(new URL(request.url).pathname);
	const methods = allowedMethodsForPath(pathname);
	if (!methods) {
		return response;
	}

	const headers = new Headers(response.headers);
	applyAgentDiscoveryCorsHeaders(headers, methods);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}
