import { handle } from "@astrojs/cloudflare/handler";

import { pageAliasRedirect } from "../src/config/redirects.ts";
import { BLOG_HTML_CACHE_CONTROL } from "../src/lib/content/cache.ts";
import { isRetiredSitePath } from "../src/lib/content/retired-paths.ts";
import { isSitemapIndexDocument } from "../src/lib/content/sitemap-aliases.ts";
import { gadgetSlugFromPath } from "../src/lib/gadgets/gadgets.ts";
import {
	permanentRedirectStatus,
	trailingSlashRedirectUrl,
	wwwApexRedirectUrl,
} from "../src/utils/canonical.ts";
import { A2A_PATH, a2aAgentCard, handleA2a } from "./agent-card.ts";
import {
	handleAgentDiscoveryPreflight,
	withAgentDiscoveryCors,
} from "./agent-discovery-cors.ts";
import {
	AGENT_SKILL_MARKDOWN,
	AGENT_SKILL_PATH,
	agentSkillsIndex,
} from "./agent-skills.ts";
import { API_CATALOG_MEDIA_TYPE, buildApiCatalog } from "./api-catalog.ts";
import { agentAuthRegisterResponse, authMarkdown } from "./auth-md.ts";
import {
	buildLlmsFullText,
	loadSitemapIndexXml,
	readLlmsBlogSection,
} from "./content/blog-manifest.ts";
import { formatSitemapLastmod } from "./content/derived.ts";
import { buildLlmsOverviewMarkdown } from "./content/llms.ts";
import { loadSiteManifest } from "./content/site-manifest.ts";
import {
	createStaticDiscoveryResponder,
	discoveryResponse,
} from "./discovery-cache.ts";
import {
	addPublicHtmlDiscoveryHeaders,
	shouldAttachHtmlDiscoveryHeaders,
} from "./discovery-headers.ts";
import {
	DID_WEB_PATH,
	aiCatalog,
	didWebDocument,
} from "./discovery/ai-catalog.ts";
import { POPPY_PATH, poppyManifest } from "./discovery/poppy.ts";
import { promoteHtmlCspHeader } from "./html-csp-header.ts";
import {
	appendHeaderToken,
	cancelBody,
	isHead,
	logStructuredError,
	normalizePathname,
} from "./http-utils.ts";
import {
	htmlOriginRequest,
	negotiateHtmlMarkdown,
} from "./markdown-response.ts";
import { handleMcp, mcpServerCard } from "./mcp.ts";
import {
	AUTH_MD_OIDC_PARAGRAPH,
	NESTED_OAUTH_AUTHORIZATION_SERVER_PATH,
	OAUTH_AUTHORIZATION_SERVER_PATH,
	OPENID_CONFIGURATION_PATH,
} from "./oauth-discovery.ts";
import {
	oauthAuthorizationServer,
	oauthProtectedResource,
} from "./oauth-metadata.ts";
import { dispatchWorkerQueue } from "./queue-dispatch.ts";
import {
	SECURITY_HEADERS,
	withBaselineSecurityHeaders,
} from "./security-headers.ts";
import {
	SECURITY_TXT,
	SECURITY_TXT_CONTENT_TYPE,
	SECURITY_TXT_PATH,
} from "./security-txt.ts";
import { CONTENT_SIGNAL, SITE_HOST, SITE_URL } from "./site-constants.ts";
import { servePdf } from "./slides/pdf-route.ts";
import {
	isPrintQuery,
	parseSlideDeckSlug,
	parseSlidePdfSlug,
} from "./slides/pdf.ts";
import {
	WELL_KNOWN_JSON_NOT_FOUND,
	shouldDelegateToAstroHandler,
	wellKnownMissingKind,
} from "./well-known.ts";

type CacheStore = { default: Cache };

function defaultCache(): Cache | null {
	if (typeof caches === "undefined") {
		return null;
	}
	return (caches as unknown as CacheStore).default ?? null;
}

const AGENT_CLAIM_PATH = "/agent/claim";
const AGENT_AUTH_ALLOW = "GET, HEAD, POST, OPTIONS";
const DEPLOY_HOOK_TIMEOUT_MS = 10_000;
const STATIC_ASSET_EXTENSION =
	/\.(?:js|mjs|css|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|json|xml|txt|pdf|mp4|webm|mp3|ogg|wasm)$/i;

export { PdfWorkflow } from "./slides/pdf-workflow.ts";

async function siteOverviewMarkdown(env: Env): Promise<string> {
	const blogSection = await readLlmsBlogSection(env.ASSETS, SITE_URL);
	return buildLlmsOverviewMarkdown(SITE_URL, blogSection);
}

async function llmsFullText(env: Env): Promise<string> {
	return buildLlmsFullText(env.ASSETS, SITE_URL);
}

const AUTH_MD = authMarkdown(SITE_URL, SITE_HOST, AUTH_MD_OIDC_PARAGRAPH);

const STATIC_DISCOVERY_RESPONDERS = {
	authMd: createStaticDiscoveryResponder(
		() => AUTH_MD,
		"text/markdown; charset=utf-8",
	),
	securityTxt: createStaticDiscoveryResponder(
		() => SECURITY_TXT,
		SECURITY_TXT_CONTENT_TYPE,
	),
	apiCatalog: createStaticDiscoveryResponder(
		() => JSON.stringify(buildApiCatalog(SITE_URL), null, 2),
		API_CATALOG_MEDIA_TYPE,
	),
	didWeb: createStaticDiscoveryResponder(
		() => JSON.stringify(didWebDocument(), null, 2),
		"application/did+json; charset=utf-8",
	),
	aiCatalog: createStaticDiscoveryResponder(
		() => JSON.stringify(aiCatalog(), null, 2),
		"application/json; charset=utf-8",
	),
	poppy: createStaticDiscoveryResponder(
		() => JSON.stringify(poppyManifest(), null, 2),
		"application/json; charset=utf-8",
	),
	mcpServerCard: createStaticDiscoveryResponder(
		() => JSON.stringify(mcpServerCard(), null, 2),
		"application/json; charset=utf-8",
	),
	agentSkillsIndex: createStaticDiscoveryResponder(
		async () =>
			JSON.stringify(
				await agentSkillsIndex(SITE_URL, AGENT_SKILL_MARKDOWN),
				null,
				2,
			),
		"application/json; charset=utf-8",
	),
	agentSkillMarkdown: createStaticDiscoveryResponder(
		() => AGENT_SKILL_MARKDOWN,
		"text/markdown; charset=utf-8",
	),
	a2aAgentCard: createStaticDiscoveryResponder(
		() => JSON.stringify(a2aAgentCard(), null, 2),
		"application/json; charset=utf-8",
	),
	oauthAuthorizationServer: createStaticDiscoveryResponder(
		() => JSON.stringify(oauthAuthorizationServer(SITE_URL), null, 2),
		"application/json; charset=utf-8",
	),
	oauthProtectedResource: createStaticDiscoveryResponder(
		() => JSON.stringify(oauthProtectedResource(SITE_URL), null, 2),
		"application/json; charset=utf-8",
	),
} as const;

function wwwApexRedirect(request: Request, url: URL): Response | null {
	const location = wwwApexRedirectUrl(url);
	if (!location) {
		return null;
	}
	return Response.redirect(location, permanentRedirectStatus(request.method));
}

function setGeneratedHeaders(headers: Headers): void {
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		headers.set(name, value);
	}
	headers.set("Content-Signal", CONTENT_SIGNAL);
}

function textResponse(
	request: Request,
	body: string,
	contentType: string,
	init: ResponseInit = {},
): Response {
	const headers = new Headers(init.headers);
	headers.set("Content-Type", contentType);
	setGeneratedHeaders(headers);

	return new Response(isHead(request) ? null : body, {
		...init,
		headers,
	});
}

function jsonResponse(
	request: Request,
	value: unknown,
	init: ResponseInit = {},
): Response {
	return textResponse(
		request,
		JSON.stringify(value, null, 2),
		"application/json; charset=utf-8",
		init,
	);
}

async function discoveryTextResponse(
	request: Request,
	body: string,
	contentType: string,
	init: ResponseInit = {},
): Promise<Response> {
	const headers = new Headers(init.headers);
	setGeneratedHeaders(headers);
	return discoveryResponse(request, body, contentType, {
		...init,
		headers,
	});
}

async function staticDiscoveryResponse(
	responder: (request: Request, init?: ResponseInit) => Promise<Response>,
	request: Request,
	init: ResponseInit = {},
): Promise<Response> {
	const headers = new Headers(init.headers);
	setGeneratedHeaders(headers);
	return responder(request, {
		...init,
		headers,
	});
}

function notFoundResponse(request: Request, init: ResponseInit = {}): Response {
	return textResponse(request, "Not Found", "text/plain; charset=utf-8", {
		...init,
		status: 404,
	});
}

function agentAuthClaimResponse() {
	return {
		identity_type: "anonymous",
		claimed: true,
		status: "complete",
		credential_required: false,
		scopes: ["public:read"],
		note: "Public content on ta93abe.com requires no claim ceremony or secret. This acknowledgment completes immediately.",
		resources: {
			home: `${SITE_URL}/`,
			llms: `${SITE_URL}/llms.txt`,
			sitemap: `${SITE_URL}/sitemap-index.xml`,
		},
	};
}

function isBlogHtmlPath(pathname: string): boolean {
	return pathname === "/blog" || pathname.startsWith("/blog/");
}

function shouldCacheBlogHtml(url: URL): boolean {
	const host = url.hostname;
	return (
		host !== "localhost" &&
		host !== "127.0.0.1" &&
		host !== "::1" &&
		host !== "[::1]"
	);
}

async function fetchAstro(
	request: Request,
	env: Env,
	ctx: ExecutionContext,
): Promise<Response> {
	const url = new URL(request.url);
	const pathname = normalizePathname(url.pathname);
	const method = request.method.toUpperCase();
	const cache =
		method === "GET" && shouldCacheBlogHtml(url) && isBlogHtmlPath(pathname)
			? defaultCache()
			: null;

	if (cache) {
		try {
			const cached = await cache.match(request);
			if (cached) {
				return cached;
			}
		} catch (error) {
			logStructuredError("blog_cache_match_failed", {
				path: pathname,
				error: error instanceof Error ? error.message : String(error),
			});
		}
	}

	const response = await handle(request, env, ctx);
	const contentType = response.headers.get("Content-Type") ?? "";
	if (cache && response.ok && contentType.includes("text/html")) {
		const headers = new Headers(response.headers);
		headers.set("Cache-Control", BLOG_HTML_CACHE_CONTROL);
		headers.set("Vary", appendHeaderToken(headers.get("Vary"), "Accept"));
		const cached = new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		});
		ctx.waitUntil(
			cache.put(request, cached.clone()).catch((error) => {
				logStructuredError("blog_cache_put_failed", {
					path: pathname,
					error: error instanceof Error ? error.message : String(error),
				});
			}),
		);
		return cached;
	}

	return response;
}

async function handleSiteRequest(
	request: Request,
	url: URL,
	env: Env,
	ctx: ExecutionContext,
): Promise<Response> {
	const pathname = normalizePathname(url.pathname);
	const method = request.method.toUpperCase();
	const isGetOrHead = method === "GET" || method === "HEAD";

	const pdfSlug = parseSlidePdfSlug(pathname);
	if (pdfSlug && isGetOrHead) {
		return servePdf(request, env, pdfSlug);
	}

	const printSlug = parseSlideDeckSlug(pathname);
	if (printSlug && isPrintQuery(url.searchParams.get("print")) && isGetOrHead) {
		return Response.redirect(
			new URL(`/slides/${printSlug}/print/`, request.url),
			301,
		);
	}

	if (isRetiredSitePath(pathname) && isGetOrHead) {
		return Response.redirect(new URL("/", url), 301);
	}

	if (isGetOrHead) {
		const alias = pageAliasRedirect(pathname);
		if (alias) {
			return Response.redirect(new URL(alias, url), 301);
		}
		const location = trailingSlashRedirectUrl(url);
		if (location) {
			return Response.redirect(location, 301);
		}
	}

	if (shouldDelegateToAstroHandler(method, pathname)) {
		return handle(request, env, ctx);
	}

	if (pathname === "/llms.txt") {
		return discoveryTextResponse(
			request,
			await siteOverviewMarkdown(env),
			"text/plain; charset=utf-8",
			{
				headers: { "Cache-Control": BLOG_HTML_CACHE_CONTROL },
			},
		);
	}

	if (pathname === "/llms-full.txt") {
		return discoveryTextResponse(
			request,
			await llmsFullText(env),
			"text/plain; charset=utf-8",
			{
				headers: { "Cache-Control": BLOG_HTML_CACHE_CONTROL },
			},
		);
	}

	if (isSitemapIndexDocument(pathname) && isGetOrHead) {
		let xml: string | undefined;
		let lastModified: string | null = null;
		try {
			const staticSitemap = await env.ASSETS.fetch(
				new Request(new URL("/sitemap-0.xml", SITE_URL)),
			);
			if (staticSitemap.ok) {
				lastModified = staticSitemap.headers.get("Last-Modified");
				if (formatSitemapLastmod(lastModified ?? undefined)) {
					await cancelBody(staticSitemap);
				} else {
					xml = await staticSitemap.text();
				}
			} else {
				await cancelBody(staticSitemap);
			}
		} catch {
			// fall through to the request-time lastmod fallback
		}
		return discoveryTextResponse(
			request,
			await loadSitemapIndexXml(env.ASSETS, SITE_URL, {
				xml,
				lastModified,
			}),
			"application/xml; charset=utf-8",
			{
				headers: { "Cache-Control": BLOG_HTML_CACHE_CONTROL },
			},
		);
	}

	if (pathname === "/auth.md") {
		return staticDiscoveryResponse(STATIC_DISCOVERY_RESPONDERS.authMd, request);
	}

	if (pathname === "/agent/auth" || pathname === AGENT_CLAIM_PATH) {
		if (method === "OPTIONS") {
			const headers = new Headers({ Allow: AGENT_AUTH_ALLOW });
			setGeneratedHeaders(headers);
			return new Response(null, { status: 204, headers });
		}
		if (method !== "GET" && method !== "POST" && method !== "HEAD") {
			return textResponse(
				request,
				"Method Not Allowed",
				"text/plain; charset=utf-8",
				{
					status: 405,
					headers: {
						Allow: AGENT_AUTH_ALLOW,
						"Cache-Control": "no-store",
					},
				},
			);
		}
		return jsonResponse(
			request,
			pathname === AGENT_CLAIM_PATH
				? agentAuthClaimResponse()
				: agentAuthRegisterResponse(SITE_URL),
			{
				headers: {
					Allow: AGENT_AUTH_ALLOW,
					...(method === "POST" ? { "Cache-Control": "no-store" } : {}),
				},
			},
		);
	}

	if (pathname === SECURITY_TXT_PATH) {
		// RFC 9116: /.well-known/security.txt
		return staticDiscoveryResponse(
			STATIC_DISCOVERY_RESPONDERS.securityTxt,
			request,
		);
	}

	if (pathname === "/.well-known/api-catalog") {
		return staticDiscoveryResponse(
			STATIC_DISCOVERY_RESPONDERS.apiCatalog,
			request,
		);
	}

	if (pathname === DID_WEB_PATH) {
		return staticDiscoveryResponse(STATIC_DISCOVERY_RESPONDERS.didWeb, request);
	}

	if (
		pathname === "/.well-known/ai-catalog.json" ||
		pathname === "/.well-known/ard.json"
	) {
		return staticDiscoveryResponse(
			STATIC_DISCOVERY_RESPONDERS.aiCatalog,
			request,
		);
	}

	if (pathname === POPPY_PATH) {
		return staticDiscoveryResponse(STATIC_DISCOVERY_RESPONDERS.poppy, request);
	}

	if (
		pathname === "/.well-known/mcp/server-card.json" ||
		pathname === "/.well-known/mcp.json"
	) {
		return staticDiscoveryResponse(
			STATIC_DISCOVERY_RESPONDERS.mcpServerCard,
			request,
		);
	}

	if (pathname === "/.well-known/agent-skills/index.json") {
		return staticDiscoveryResponse(
			STATIC_DISCOVERY_RESPONDERS.agentSkillsIndex,
			request,
		);
	}

	if (pathname === normalizePathname(AGENT_SKILL_PATH)) {
		return staticDiscoveryResponse(
			STATIC_DISCOVERY_RESPONDERS.agentSkillMarkdown,
			request,
		);
	}

	if (
		pathname === "/.well-known/agent-card.json" ||
		pathname === "/.well-known/agent.json"
	) {
		return staticDiscoveryResponse(
			STATIC_DISCOVERY_RESPONDERS.a2aAgentCard,
			request,
		);
	}

	if (pathname === NESTED_OAUTH_AUTHORIZATION_SERVER_PATH) {
		return Response.redirect(
			new URL(OAUTH_AUTHORIZATION_SERVER_PATH, url),
			308,
		);
	}

	if (pathname === OAUTH_AUTHORIZATION_SERVER_PATH) {
		return staticDiscoveryResponse(
			STATIC_DISCOVERY_RESPONDERS.oauthAuthorizationServer,
			request,
		);
	}

	if (pathname === "/.well-known/oauth-protected-resource") {
		return staticDiscoveryResponse(
			STATIC_DISCOVERY_RESPONDERS.oauthProtectedResource,
			request,
		);
	}

	if (pathname === "/mcp") {
		return handleMcp(
			request,
			{
				siteOverviewMarkdown: () => siteOverviewMarkdown(env),
				llmsFullText: () => llmsFullText(env),
			},
			(value, init) => jsonResponse(request, value, init),
		);
	}

	if (pathname === A2A_PATH) {
		return handleA2a(
			request,
			() => siteOverviewMarkdown(env),
			(value, init) => jsonResponse(request, value, init),
		);
	}

	// この host は OIDC OP ではない。AS metadata の複製を置かない。
	if (pathname === OPENID_CONFIGURATION_PATH) {
		return jsonResponse(request, WELL_KNOWN_JSON_NOT_FOUND, { status: 404 });
	}

	// Catch-all after the implemented discovery routes above.
	const wellKnownMissing = wellKnownMissingKind(
		pathname,
		request.headers.get("Accept"),
	);
	const wellKnownVaryInit: ResponseInit = pathname
		.toLowerCase()
		.endsWith(".json")
		? {}
		: { headers: { Vary: "Accept" } };
	if (wellKnownMissing === "json") {
		return jsonResponse(request, WELL_KNOWN_JSON_NOT_FOUND, {
			...wellKnownVaryInit,
			status: 404,
		});
	}
	if (wellKnownMissing === "text") {
		return notFoundResponse(request, wellKnownVaryInit);
	}

	// Explicit 404 for optional endpoints this site does not implement.
	if (
		pathname === "/openapi.json" ||
		pathname === "/api/v1" ||
		pathname === "/api"
	) {
		return notFoundResponse(request);
	}

	// 非 HTML 静的アセットの HEAD は GET へ変換せずそのまま通す（本文取得とストリーム破棄を避ける）。
	if (method === "HEAD" && STATIC_ASSET_EXTENSION.test(pathname)) {
		return handle(request, env, ctx);
	}

	// prerender HTML の CSP は meta にしか無い。HEAD でも同じヘッダを
	// 返すため、本体を読んでから空 body に戻す。
	const originRequest =
		method === "HEAD" ? new Request(request, { method: "GET" }) : request;
	const astroRequest = htmlOriginRequest(originRequest);
	const response = await fetchAstro(astroRequest, env, ctx);
	const negotiated = await negotiateHtmlMarkdown(request, response, {
		contentSignal: CONTENT_SIGNAL,
	});
	const withCsp = await promoteHtmlCspHeader(negotiated);
	// Gadget 詳細だけ /site.json を読んで、indexable かどうかで Markdown alternate を決める。
	const indexableGadgetSlugs =
		gadgetSlugFromPath(pathname) &&
		shouldAttachHtmlDiscoveryHeaders(request, withCsp)
			? new Set(
					(await loadSiteManifest(env.ASSETS, SITE_URL)).indexableGadgetSlugs,
				)
			: undefined;
	const discovered = addPublicHtmlDiscoveryHeaders(
		request,
		withCsp,
		indexableGadgetSlugs,
	);
	if (method !== "HEAD") {
		return discovered;
	}
	await cancelBody(discovered);
	return new Response(null, {
		status: discovered.status,
		statusText: discovered.statusText,
		headers: discovered.headers,
	});
}

export default {
	async fetch(request, env, ctx): Promise<Response> {
		try {
			const url = new URL(request.url);
			const hostRedirect = wwwApexRedirect(request, url);
			if (hostRedirect) {
				return withAgentDiscoveryCors(
					request,
					withBaselineSecurityHeaders(hostRedirect),
				);
			}

			const preflight = handleAgentDiscoveryPreflight(request);
			if (preflight) {
				return withBaselineSecurityHeaders(preflight);
			}

			const response = await handleSiteRequest(request, url, env, ctx);
			return withAgentDiscoveryCors(
				request,
				withBaselineSecurityHeaders(response),
			);
		} catch (error) {
			logStructuredError("worker_unhandled_error", {
				method: request.method,
				url: request.url,
				error: error instanceof Error ? error.message : String(error),
			});
			const headers = new Headers({
				"Content-Type": "text/plain; charset=utf-8",
				"Cache-Control": "no-store",
			});
			setGeneratedHeaders(headers);
			return new Response(isHead(request) ? null : "Internal Server Error", {
				status: 500,
				headers,
			});
		}
	},

	async queue(batch, env): Promise<void> {
		await dispatchWorkerQueue(batch, env);
	},

	async scheduled(_event, env): Promise<void> {
		if (!env.DEPLOY_HOOK_URL) {
			logStructuredError("deploy_hook_missing", {});
			return;
		}
		try {
			const res = await fetch(env.DEPLOY_HOOK_URL, {
				method: "POST",
				signal: AbortSignal.timeout(DEPLOY_HOOK_TIMEOUT_MS),
			});
			if (!res.ok) {
				const snippet = (await res.text()).slice(0, 500);
				logStructuredError("deploy_hook_failed", {
					status: res.status,
					body: snippet,
				});
				return;
			}
			await cancelBody(res);
		} catch (error) {
			logStructuredError("deploy_hook_request_failed", {
				error: error instanceof Error ? error.message : String(error),
			});
		}
	},
} satisfies ExportedHandler<Env>;
