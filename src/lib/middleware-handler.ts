import { pageAliasRedirect } from "@/config/redirects";
import { SITE } from "@/config/site";
import { BLOG_HTML_CACHE_CONTROL } from "@/lib/content/cache";
import { isRetiredSitePath } from "@/lib/content/retired-paths";
import { isSitemapIndexDocument } from "@/lib/content/sitemap-aliases";
import {
	permanentRedirectStatus,
	trailingSlashRedirectUrl,
} from "@/utils/canonical";

import { buildSitemapIndexXml } from "../../worker/content/derived.ts";

export type MiddlewareContextLike = {
	url: URL;
	request: Request;
	site?: URL;
	redirect: (path: string, status?: 301 | 302 | 303 | 307 | 308) => Response;
};

function withCacheControl(response: Response, value: string): Response {
	try {
		response.headers.set("Cache-Control", value);
		return response;
	} catch {
		const headers = new Headers(response.headers);
		headers.set("Cache-Control", value);
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		});
	}
}

export async function handleMiddlewareRequest(
	context: MiddlewareContextLike,
	next: () => Promise<Response>,
): Promise<Response> {
	const method = context.request.method.toUpperCase();
	if (isRetiredSitePath(context.url.pathname)) {
		return context.redirect("/", permanentRedirectStatus(method));
	}

	if (
		isSitemapIndexDocument(context.url.pathname) &&
		(method === "GET" || method === "HEAD")
	) {
		const origin = context.site?.origin ?? SITE.url;
		return new Response(
			method === "HEAD" ? null : buildSitemapIndexXml(origin),
			{
				headers: {
					"Content-Type": "application/xml; charset=utf-8",
					"Cache-Control": BLOG_HTML_CACHE_CONTROL,
				},
			},
		);
	}

	const alias = pageAliasRedirect(context.url.pathname);
	if (alias) {
		return context.redirect(alias, permanentRedirectStatus(method));
	}

	if (method === "GET" || method === "HEAD") {
		const location = trailingSlashRedirectUrl(context.url);
		if (location) {
			return context.redirect(`${location.pathname}${location.search}`, 301);
		}
	}

	const response = await next();
	const pathname = context.url.pathname.replace(/\/+$/, "") || "/";
	if (
		response.ok &&
		(pathname === "/blog" ||
			pathname.startsWith("/blog/") ||
			pathname === "/rss.xml" ||
			pathname === "/sitemap-blog.xml")
	) {
		return withCacheControl(response, BLOG_HTML_CACHE_CONTROL);
	}
	return response;
}
