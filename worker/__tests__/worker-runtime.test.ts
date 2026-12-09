import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { handleMock } = vi.hoisted(() => ({
	handleMock:
		vi.fn<
			(request: Request, env: Env, ctx: ExecutionContext) => Promise<Response>
		>(),
}));

vi.mock("@astrojs/cloudflare/handler", () => ({
	handle: handleMock,
}));

import worker from "../index.ts";
import { STRICT_TRANSPORT_SECURITY } from "../security-headers.ts";
import { createContentEnv } from "./memory-r2.ts";

function makeCtx(): { ctx: ExecutionContext; pending: Promise<unknown>[] } {
	const pending: Promise<unknown>[] = [];
	const ctx = {
		waitUntil(promise: Promise<unknown>) {
			pending.push(promise);
		},
		passThroughOnException() {},
		props: {},
	} as unknown as ExecutionContext;
	return { ctx, pending };
}

function makeEnv(
	overrides: Partial<{
		ASSETS: Fetcher;
		DEPLOY_HOOK_URL: string;
	}> = {},
): Env {
	return {
		...createContentEnv(),
		ASSETS: {
			fetch: async () => new Response("missing", { status: 404 }),
		} as unknown as Fetcher,
		DEPLOY_HOOK_URL: "https://example.invalid/deploy-hook",
		...overrides,
	} as unknown as Env;
}

async function runFetch(
	url: string,
	init: RequestInit = {},
	env: Env = makeEnv(),
	ctx: ExecutionContext = makeCtx().ctx,
): Promise<Response> {
	return worker.fetch(
		new Request(url, init) as Parameters<NonNullable<typeof worker.fetch>>[0],
		env,
		ctx,
	);
}

beforeEach(() => {
	handleMock.mockReset();
	handleMock.mockResolvedValue(
		new Response("<html><body>ok</body></html>", {
			status: 200,
			headers: { "Content-Type": "text/html; charset=utf-8" },
		}),
	);
	vi.stubGlobal("caches", {
		default: {
			match: async () => undefined,
			put: async () => undefined,
			delete: async () => true,
		},
	});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("worker runtime edge cases", () => {
	it("preserves absence of default-src 'none' CSP on 304 HTML revalidation", async () => {
		handleMock.mockResolvedValueOnce(
			new Response(null, {
				status: 304,
				headers: {
					ETag: '"page-etag"',
					"Content-Type": "text/html; charset=utf-8",
				},
			}),
		);

		const response = await runFetch("https://ta93abe.com/", {
			headers: { "If-None-Match": '"page-etag"' },
		});

		expect(response.status).toBe(304);
		expect(response.headers.get("Content-Security-Policy")).toBeNull();
		expect(response.headers.get("Strict-Transport-Security")).toBe(
			STRICT_TRANSPORT_SECURITY,
		);
	});

	it("promotes meta CSP on HEAD HTML requests and cancels the unread body", async () => {
		let cancelled = false;
		const html =
			'<!doctype html><html><head><meta http-equiv="content-security-policy" content="default-src \'self\'"></head><body>hello</body></html>';
		const stream = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(new TextEncoder().encode(html));
				controller.close();
			},
			cancel() {
				cancelled = true;
			},
		});
		handleMock.mockResolvedValueOnce(
			new Response(stream, {
				status: 200,
				headers: { "Content-Type": "text/html; charset=utf-8" },
			}),
		);

		const response = await runFetch("https://ta93abe.com/about/", {
			method: "HEAD",
		});

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Security-Policy")).toBe(
			"default-src 'self'",
		);
		expect(await response.text()).toBe("");
		expect(cancelled).toBe(false);
	});

	it("passes HEAD on static assets directly without converting to GET", async () => {
		handleMock.mockResolvedValueOnce(
			new Response(null, {
				status: 200,
				headers: {
					"Content-Type": "application/javascript; charset=utf-8",
					"Content-Length": "1234",
				},
			}),
		);

		const response = await runFetch("https://ta93abe.com/_astro/app.js", {
			method: "HEAD",
		});

		expect(response.status).toBe(200);
		expect(handleMock).toHaveBeenCalledTimes(1);
		expect(handleMock.mock.calls[0]?.[0].method).toBe("HEAD");
	});

	it("caches 200 blog HTML in caches.default on production host and skips localhost", async () => {
		const store = new Map<string, Response>();
		const match = vi.fn(async (req: Request) => store.get(req.url)?.clone());
		const put = vi.fn(async (req: Request, res: Response) => {
			store.set(req.url, res.clone());
		});
		vi.stubGlobal("caches", {
			default: { match, put, delete: async () => true },
		});

		const { ctx, pending } = makeCtx();
		const first = await runFetch(
			"https://ta93abe.com/blog/",
			{},
			makeEnv(),
			ctx,
		);
		await Promise.all(pending);
		expect(first.status).toBe(200);
		expect(put).toHaveBeenCalledTimes(1);

		const second = await runFetch("https://ta93abe.com/blog/");
		expect(second.status).toBe(200);
		expect(handleMock).toHaveBeenCalledTimes(1);

		await runFetch("http://localhost:4321/blog/");
		expect(handleMock).toHaveBeenCalledTimes(2);
	});

	it("does not fetch /site.json on 404 gadget detail responses", async () => {
		const assetFetch = vi.fn(
			async () => new Response("missing", { status: 404 }),
		);
		handleMock.mockResolvedValueOnce(
			new Response("<html>404</html>", {
				status: 404,
				headers: { "Content-Type": "text/html; charset=utf-8" },
			}),
		);

		const response = await runFetch(
			"https://ta93abe.com/gadgets/unknown-item/",
			{},
			makeEnv({ ASSETS: { fetch: assetFetch } as unknown as Fetcher }),
		);

		expect(response.status).toBe(404);
		expect(assetFetch).not.toHaveBeenCalled();
	});

	it("catches unexpected errors at the top level with baseline security headers", async () => {
		const errorSpy = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		handleMock.mockRejectedValueOnce(new Error("boom"));

		const response = await runFetch("https://ta93abe.com/about/");

		expect(response.status).toBe(500);
		expect(response.headers.get("Strict-Transport-Security")).toBe(
			STRICT_TRANSPORT_SECURITY,
		);
		expect(response.headers.get("Cache-Control")).toBe("no-store");
		expect(await response.text()).toBe("Internal Server Error");
		expect(errorSpy).toHaveBeenCalledTimes(1);
		expect(JSON.parse(String(errorSpy.mock.calls[0]?.[0]))).toMatchObject({
			level: "error",
			event: "worker_unhandled_error",
			error: "boom",
		});
	});

	it("supports ETag and 304 on sitemap-index, llms.txt, llms-full.txt, and security.txt", async () => {
		const env = makeEnv({
			ASSETS: {
				fetch: async (input: RequestInfo | URL) => {
					const pathname = new URL(
						input instanceof Request ? input.url : String(input),
					).pathname;
					if (pathname === "/sitemap-0.xml") {
						return new Response("<urlset />", {
							status: 200,
							headers: { "Last-Modified": "Wed, 01 Apr 2026 12:00:00 GMT" },
						});
					}
					if (pathname === "/blog.json") {
						return Response.json({ posts: [] });
					}
					if (pathname === "/site.json") {
						return Response.json({
							works: [],
							links: [],
							indexableGadgetSlugs: [],
						});
					}
					return new Response("missing", { status: 404 });
				},
			} as unknown as Fetcher,
		});

		for (const path of [
			"/sitemap-index.xml",
			"/sitemap.xml",
			"/llms.txt",
			"/llms-full.txt",
			"/.well-known/security.txt",
		]) {
			const fresh = await runFetch(`https://ta93abe.com${path}`, {}, env);
			expect(fresh.status, path).toBe(200);
			const etag = fresh.headers.get("ETag");
			expect(etag, `${path} ETag`).toMatch(/^"[0-9a-f]{64}"$/);

			const cached = await runFetch(
				`https://ta93abe.com${path}`,
				{ headers: { "If-None-Match": etag! } },
				env,
			);
			expect(cached.status, `${path} 304`).toBe(304);
		}
	});

	it("sets Vary: Accept on non-.json well-known 404s and redirects retired/alias/print paths", async () => {
		const missing = await runFetch("https://ta93abe.com/.well-known/ucp", {
			headers: { Accept: "application/json" },
		});
		expect(missing.status).toBe(404);
		expect(missing.headers.get("Vary")).toBe("Accept");

		const retired = await runFetch("https://ta93abe.com/gallery");
		expect(retired.status).toBe(301);
		expect(retired.headers.get("Location")).toBe("https://ta93abe.com/");

		const alias = await runFetch("https://ta93abe.com/careers");
		expect(alias.status).toBe(301);
		expect(alias.headers.get("Location")).toBe("https://ta93abe.com/about/");

		const print = await runFetch("https://ta93abe.com/slides/showcase?print=1");
		expect(print.status).toBe(301);
		expect(print.headers.get("Location")).toBe(
			"https://ta93abe.com/slides/showcase/print/",
		);
	});
});

describe("worker scheduled deploy hook", () => {
	it("logs structured error when DEPLOY_HOOK_URL is missing", async () => {
		const errorSpy = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		const fetchSpy = vi.spyOn(globalThis, "fetch");

		await worker.scheduled!(
			{} as ScheduledController,
			makeEnv({ DEPLOY_HOOK_URL: "" }),
		);

		expect(fetchSpy).not.toHaveBeenCalled();
		expect(errorSpy).toHaveBeenCalledTimes(1);
		expect(JSON.parse(String(errorSpy.mock.calls[0]?.[0]))).toMatchObject({
			event: "deploy_hook_missing",
		});
	});

	it("POSTs to DEPLOY_HOOK_URL with a timeout signal and logs non-2xx responses", async () => {
		const errorSpy = vi
			.spyOn(console, "error")
			.mockImplementation(() => undefined);
		const fetchSpy = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValueOnce(new Response("ok", { status: 200 }))
			.mockResolvedValueOnce(new Response("bad gateway", { status: 502 }));

		await worker.scheduled!({} as ScheduledController, makeEnv());
		expect(fetchSpy).toHaveBeenCalledWith(
			"https://example.invalid/deploy-hook",
			expect.objectContaining({
				method: "POST",
				signal: expect.any(AbortSignal),
			}),
		);
		expect(errorSpy).not.toHaveBeenCalled();

		await worker.scheduled!({} as ScheduledController, makeEnv());
		expect(errorSpy).toHaveBeenCalledTimes(1);
		expect(JSON.parse(String(errorSpy.mock.calls[0]?.[0]))).toMatchObject({
			event: "deploy_hook_failed",
			status: 502,
		});
	});
});
