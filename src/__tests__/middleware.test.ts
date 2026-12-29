import { describe, expect, it, vi } from "vitest";

import { BLOG_HTML_CACHE_CONTROL } from "@/lib/content/cache";
import {
	handleMiddlewareRequest,
	type MiddlewareContextLike,
} from "@/lib/middleware-handler";

function makeContext(urlString: string, method = "GET"): MiddlewareContextLike {
	const url = new URL(urlString);
	return {
		url,
		request: new Request(url, { method }),
		site: new URL("https://ta93abe.com"),
		redirect(path: string, status = 302) {
			return new Response(null, { status, headers: { Location: path } });
		},
	};
}

describe("middleware", () => {
	it("redirects retired paths with 301 for GET and 308 for POST", async () => {
		const next = vi.fn(async () => new Response("ok"));
		const getRes = await handleMiddlewareRequest(
			makeContext("https://ta93abe.com/gallery/foo", "GET"),
			next,
		);
		expect(getRes.status).toBe(301);
		expect(getRes.headers.get("Location")).toBe("/");

		const postRes = await handleMiddlewareRequest(
			makeContext("https://ta93abe.com/atelier", "POST"),
			next,
		);
		expect(postRes.status).toBe(308);
		expect(postRes.headers.get("Location")).toBe("/");
		expect(next).not.toHaveBeenCalled();
	});

	it("redirects page aliases with 301 for GET and 308 for POST", async () => {
		const next = vi.fn(async () => new Response("ok"));
		const getRes = await handleMiddlewareRequest(
			makeContext("https://ta93abe.com/careers", "GET"),
			next,
		);
		expect(getRes.status).toBe(301);
		expect(getRes.headers.get("Location")).toBe("/about/");

		const postRes = await handleMiddlewareRequest(
			makeContext("https://ta93abe.com/careers", "POST"),
			next,
		);
		expect(postRes.status).toBe(308);
		expect(postRes.headers.get("Location")).toBe("/about/");
	});

	it("serves sitemap index XML on GET and empty body on HEAD", async () => {
		const next = vi.fn(async () => new Response("ok"));
		const getRes = await handleMiddlewareRequest(
			makeContext("https://ta93abe.com/sitemap.xml", "GET"),
			next,
		);
		expect(getRes.status).toBe(200);
		expect(getRes.headers.get("Content-Type")).toBe(
			"application/xml; charset=utf-8",
		);
		expect(await getRes.text()).toContain("sitemap-blog.xml");

		const headRes = await handleMiddlewareRequest(
			makeContext("https://ta93abe.com/sitemap-index.xml", "HEAD"),
			next,
		);
		expect(headRes.status).toBe(200);
		expect(await headRes.text()).toBe("");
	});

	it("redirects non-trailing-slash pages on GET/HEAD", async () => {
		const next = vi.fn(async () => new Response("ok"));
		const res = await handleMiddlewareRequest(
			makeContext("https://ta93abe.com/about?ref=x", "GET"),
			next,
		);
		expect(res.status).toBe(301);
		expect(res.headers.get("Location")).toBe("/about/?ref=x");
	});

	it("sets blog Cache-Control even when next() returns immutable headers", async () => {
		const immutable = new Response("ok", { status: 200 });
		vi.spyOn(immutable.headers, "set").mockImplementation(() => {
			throw new TypeError("immutable");
		});
		const res = await handleMiddlewareRequest(
			makeContext("https://ta93abe.com/blog/post/", "GET"),
			async () => immutable,
		);
		expect(res.headers.get("Cache-Control")).toBe(BLOG_HTML_CACHE_CONTROL);
		expect(await res.text()).toBe("ok");
	});
});
