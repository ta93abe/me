import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { dispatchWorkerQueue } from "../queue-dispatch.ts";
import { handlePdfQueue } from "../slides/pdf-queue.ts";
import { servePdf } from "../slides/pdf-route.ts";
import { PdfWorkflow } from "../slides/pdf-workflow.ts";
import {
	deckVersion,
	PDF_CACHE_CONTROL,
	PDF_ORIGIN,
	PDF_PAGE,
	PDF_QUEUE_NAME,
	PDF_QUICK_ACTION,
	parseSlidePdfSlug,
	pdfCanonicalLinkHeader,
	pdfObjectKey,
	pdfWorkflowId,
	playerDeckUrl,
	printDeckUrl,
} from "../slides/pdf.ts";
import { createMemoryR2 } from "./memory-r2.ts";

const pdfBytes = new TextEncoder().encode("%PDF-1.4 showcase");
const deckHtml = "<html>showcase deck</html>";

const html = (body: string, status = 200) =>
	new Response(body, {
		status,
		headers: { "content-type": "text/html; charset=utf-8" },
	});

const assets = {
	fetch: async (input: RequestInfo | URL) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		if (url.pathname === "/slides/showcase/index.html") {
			return html(deckHtml);
		}
		return html("missing", 404);
	},
} as Fetcher;

describe("PDF page contract", () => {
	it("uses a 16:9 page without a named paper format", () => {
		expect(PDF_PAGE).toEqual({ width: "13.333in", height: "7.5in" });
		expect(PDF_QUICK_ACTION.pdfOptions).toEqual(
			expect.objectContaining({
				printBackground: true,
				preferCSSPageSize: true,
				width: "13.333in",
				height: "7.5in",
			}),
		);
		expect("format" in PDF_QUICK_ACTION.pdfOptions).toBe(false);
		expect("landscape" in PDF_QUICK_ACTION.pdfOptions).toBe(false);
		expect(PDF_QUICK_ACTION.emulateMediaType).toBe("print");
	});

	it("points Browser Run at the public print URL", () => {
		expect(printDeckUrl(PDF_ORIGIN, "showcase")).toBe(
			"https://ta93abe.com/slides/showcase/print/",
		);
	});

	it("points the PDF Link header at the player HTML", () => {
		expect(playerDeckUrl(PDF_ORIGIN, "showcase")).toBe(
			"https://ta93abe.com/slides/showcase/",
		);
		expect(pdfCanonicalLinkHeader(PDF_ORIGIN, "showcase")).toBe(
			'<https://ta93abe.com/slides/showcase/>; rel="canonical"',
		);
		expect(PDF_CACHE_CONTROL).toBe("public, max-age=86400, must-revalidate");
	});

	it("matches /slides/<slug>.pdf without treating the extension as a param name", () => {
		expect(parseSlidePdfSlug("/slides/showcase.pdf")).toBe("showcase");
		expect(parseSlidePdfSlug("/slides/showcase")).toBeNull();
		expect(parseSlidePdfSlug("/slides/Not_Valid.pdf")).toBeNull();
	});

	it.each([
		"snowflake-clickops-limits",
		"snowflake-dbt",
		"snowflake-observability",
	])("keeps snowflake deck %s on the PDF route contract", (slug) => {
		expect(parseSlidePdfSlug(`/slides/${slug}.pdf`)).toBe(slug);
		expect(printDeckUrl(PDF_ORIGIN, slug)).toBe(
			`https://ta93abe.com/slides/${slug}/print/`,
		);
		expect(pdfCanonicalLinkHeader(PDF_ORIGIN, slug)).toBe(
			`<https://ta93abe.com/slides/${slug}/>; rel="canonical"`,
		);
		expect(pdfObjectKey(slug)).toBe(`derived/slides/pdf/${slug}.pdf`);
	});

	it("overrides hidden slides in print CSS so one slide is one page", () => {
		const css = readFileSync("src/slides/player/player.css", "utf8");
		const print = css.split("@media print")[1] ?? "";
		expect(print).toContain(".slide[hidden]");
		expect(print).toContain("display: flex !important");
		expect(print).toContain("size: 13.333in 7.5in;");
		expect(print).not.toContain("landscape");
		expect(css).toContain("html.is-print .slide[hidden]");
	});

	it("keeps gradients, Shiki, and click highlights in print CSS", () => {
		const css = readFileSync("src/slides/player/player.css", "utf8");
		const print = css.split("@media print")[1] ?? "";
		expect(css).toContain("print-color-adjust: exact");
		expect(print).toContain(".slide-body pre.shiki");
		expect(print).toContain(".line[data-click-highlight]");
		expect(print).toContain(".fragment");
	});
});

const serveStoredPdf = async (
	slug: string,
	htmlBody: string,
	requestUrl = `https://ta93abe.com/slides/${slug}.pdf`,
) => {
	const version = await deckVersion(htmlBody);
	const content = createMemoryR2();
	await content.put(pdfObjectKey(slug), pdfBytes, {
		httpMetadata: { contentType: "application/pdf" },
		customMetadata: { version },
	});
	return servePdf(
		new Request(requestUrl),
		{
			ASSETS: {
				fetch: async () => html(htmlBody),
			} as unknown as Fetcher,
			CONTENT: content,
			PDF_QUEUE: { send: async () => undefined },
		} as unknown as Env,
		slug,
	);
};

describe("GET /slides/<slug>.pdf", () => {
	it("adds X-Robots-Tag noindex when the player HTML is noindex", async () => {
		const noindexHtml =
			'<html><head><meta name="robots" content="noindex, follow"></head></html>';
		const response = await serveStoredPdf("showcase", noindexHtml);
		expect(response.status).toBe(200);
		expect(response.headers.get("x-robots-tag")).toBe("noindex");
		expect(response.headers.get("link")).toBe(
			'<https://ta93abe.com/slides/showcase/>; rel="canonical"',
		);
	});

	it("does not noindex listed player PDFs", async () => {
		const version = await deckVersion(deckHtml);
		const content = createMemoryR2();
		await content.put(pdfObjectKey("showcase"), pdfBytes, {
			httpMetadata: { contentType: "application/pdf" },
			customMetadata: { version },
		});
		const response = await servePdf(
			new Request("https://ta93abe.com/slides/showcase.pdf"),
			{
				ASSETS: assets,
				CONTENT: content,
				PDF_QUEUE: { send: async () => undefined },
			} as unknown as Env,
			"showcase",
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("x-robots-tag")).toBeNull();
		expect(response.headers.get("link")).toBe(
			'<https://ta93abe.com/slides/showcase/>; rel="canonical"',
		);
	});

	it("returns the CONTENT object when the stored version matches the deck", async () => {
		const version = await deckVersion(deckHtml);
		const content = createMemoryR2();
		await content.put(pdfObjectKey("showcase"), pdfBytes, {
			httpMetadata: { contentType: "application/pdf" },
			customMetadata: { version },
		});
		const response = await servePdf(
			new Request("https://ta93abe.com/slides/showcase.pdf"),
			{
				ASSETS: assets,
				CONTENT: content,
				PDF_QUEUE: { send: async () => undefined },
			} as unknown as Env,
			"showcase",
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("application/pdf");
		expect(response.headers.get("content-disposition")).toContain(
			"showcase.pdf",
		);
		expect(response.headers.get("etag")).toBe(`"${version}"`);
		expect(response.headers.get("cache-control")).toBe(PDF_CACHE_CONTROL);
		expect(response.headers.get("link")).toBe(
			'<https://ta93abe.com/slides/showcase/>; rel="canonical"',
		);
		expect(await response.text()).toContain("%PDF");
	});

	it.each([
		"snowflake-clickops-limits",
		"snowflake-dbt",
		"snowflake-observability",
	])("canonicalizes listed deck PDF %s to the player HTML", async (slug) => {
		const response = await serveStoredPdf(slug, deckHtml);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("application/pdf");
		expect(response.headers.get("link")).toBe(
			`<https://ta93abe.com/slides/${slug}/>; rel="canonical"`,
		);
		expect(response.headers.get("x-robots-tag")).toBeNull();
		expect(response.headers.get("cache-control")).toBe(PDF_CACHE_CONTROL);
	});

	it("does not advertise a canonical on generating or missing PDFs", async () => {
		const generating = await servePdf(
			new Request("https://ta93abe.com/slides/showcase.pdf"),
			{
				ASSETS: assets,
				CONTENT: createMemoryR2(),
				PDF_QUEUE: { send: async () => undefined },
			} as unknown as Env,
			"showcase",
		);
		expect(generating.status).toBe(202);
		expect(generating.headers.get("link")).toBeNull();

		const missing = await servePdf(
			new Request("https://ta93abe.com/slides/no-such-deck.pdf"),
			{
				ASSETS: assets,
				CONTENT: createMemoryR2(),
				PDF_QUEUE: { send: async () => undefined },
			} as unknown as Env,
			"no-such-deck",
		);
		expect(missing.status).toBe(404);
		expect(missing.headers.get("link")).toBeNull();
	});

	it("enqueues generation against production origin and returns 202 when missing", async () => {
		const sent: unknown[] = [];
		const response = await servePdf(
			new Request("https://preview.example/slides/showcase.pdf"),
			{
				ASSETS: assets,
				CONTENT: createMemoryR2(),
				PDF_QUEUE: {
					send: async (body: unknown) => {
						sent.push(body);
					},
				},
			} as unknown as Env,
			"showcase",
		);
		expect(response.status).toBe(202);
		expect(response.headers.get("retry-after")).toBe("3");
		expect(await response.json()).toEqual({
			ok: true,
			status: "generating",
			slug: "showcase",
		});
		expect(sent).toEqual([
			{
				slug: "showcase",
				origin: PDF_ORIGIN,
				version: await deckVersion(deckHtml),
			},
		]);
	});

	it("uses ASSETS 404 for unknown decks", async () => {
		const response = await servePdf(
			new Request("https://ta93abe.com/slides/no-such-deck.pdf"),
			{
				ASSETS: assets,
				CONTENT: createMemoryR2(),
				PDF_QUEUE: { send: async () => undefined },
			} as unknown as Env,
			"no-such-deck",
		);
		expect(response.status).toBe(404);
		expect(await response.text()).toContain("missing");
	});

	it("returns 304 on matching If-None-Match and includes Content-Length on 200", async () => {
		const version = await deckVersion(deckHtml);
		const content = createMemoryR2();
		await content.put(pdfObjectKey("showcase"), pdfBytes, {
			httpMetadata: { contentType: "application/pdf" },
			customMetadata: { version },
		});
		const env = {
			ASSETS: assets,
			CONTENT: content,
			PDF_QUEUE: { send: async () => undefined },
		} as unknown as Env;

		const ok = await servePdf(
			new Request("https://ta93abe.com/slides/showcase.pdf"),
			env,
			"showcase",
		);
		expect(ok.headers.get("content-length")).toBe(String(pdfBytes.byteLength));

		const notModified = await servePdf(
			new Request("https://ta93abe.com/slides/showcase.pdf", {
				headers: { "If-None-Match": `"${version}"` },
			}),
			env,
			"showcase",
		);
		expect(notModified.status).toBe(304);
		expect(notModified.headers.get("etag")).toBe(`"${version}"`);
		expect(await notModified.text()).toBe("");
	});

	it("serves HEAD without a body and does not enqueue generation on HEAD miss", async () => {
		const sent: unknown[] = [];
		const content = createMemoryR2();
		const env = {
			ASSETS: assets,
			CONTENT: content,
			PDF_QUEUE: {
				send: async (job: unknown) => {
					sent.push(job);
				},
			},
		} as unknown as Env;

		const miss = await servePdf(
			new Request("https://ta93abe.com/slides/showcase.pdf", {
				method: "HEAD",
			}),
			env,
			"showcase",
		);
		expect(miss.status).toBe(202);
		expect(miss.headers.get("cache-control")).toBe("no-store");
		expect(await miss.text()).toBe("");
		expect(sent).toEqual([]);

		const version = await deckVersion(deckHtml);
		await content.put(pdfObjectKey("showcase"), pdfBytes, {
			httpMetadata: { contentType: "application/pdf" },
			customMetadata: { version },
		});
		const hit = await servePdf(
			new Request("https://ta93abe.com/slides/showcase.pdf", {
				method: "HEAD",
			}),
			env,
			"showcase",
		);
		expect(hit.status).toBe(200);
		expect(hit.headers.get("content-length")).toBe(String(pdfBytes.byteLength));
		expect(await hit.text()).toBe("");
	});

	it("does not enqueue generation when ASSETS returns a non-404 error", async () => {
		const sent: unknown[] = [];
		const response = await servePdf(
			new Request("https://ta93abe.com/slides/showcase.pdf"),
			{
				ASSETS: {
					fetch: async () => new Response("upstream error", { status: 500 }),
				} as unknown as Fetcher,
				CONTENT: createMemoryR2(),
				PDF_QUEUE: {
					send: async (job: unknown) => {
						sent.push(job);
					},
				},
			} as unknown as Env,
			"showcase",
		);
		expect(response.status).toBe(500);
		expect(sent).toEqual([]);
	});
});

describe("PdfWorkflow", () => {
	it("renders the print URL and stores the PDF in CONTENT", async () => {
		const content = createMemoryR2();
		const calls: unknown[] = [];
		const env = {
			BROWSER: {
				quickAction: async (action: string, options: { url: string }) => {
					calls.push({ action, options });
					return new Response(pdfBytes, {
						headers: { "content-type": "application/pdf" },
					});
				},
			},
			CONTENT: content,
		};
		const workflow = new PdfWorkflow(
			{} as ExecutionContext,
			env as unknown as Env,
		);
		const steps: string[] = [];
		const step = {
			do: async <T>(
				name: string,
				configOrCallback: unknown,
				maybeCallback?: () => Promise<T>,
			) => {
				steps.push(name);
				const callback =
					typeof configOrCallback === "function"
						? (configOrCallback as () => Promise<T>)
						: maybeCallback;
				if (!callback) {
					throw new Error(`missing callback for ${name}`);
				}
				return callback();
			},
		};

		const result = await workflow.run(
			{
				payload: {
					slug: "showcase",
					origin: PDF_ORIGIN,
					version: "abc123",
				},
				timestamp: new Date(),
				instanceId: "pdf-showcase-abc123",
			} as never,
			step as never,
		);

		expect(result).toEqual({ ok: true, key: pdfObjectKey("showcase") });
		expect(steps).toEqual(["render-pdf", "put-r2", "purge-cache"]);
		expect(calls).toEqual([
			{
				action: "pdf",
				options: {
					...PDF_QUICK_ACTION,
					url: "https://ta93abe.com/slides/showcase/print/",
				},
			},
		]);
		const stored = await content.get(pdfObjectKey("showcase"));
		expect(stored?.customMetadata).toEqual({
			version: "abc123",
			slug: "showcase",
		});
		expect(new Uint8Array(await stored!.arrayBuffer())).toEqual(pdfBytes);
	});

	it("rejects invalid workflow payloads and non-PDF browser responses", async () => {
		const content = createMemoryR2();
		const step = {
			do: async <T>(
				_name: string,
				configOrCallback: unknown,
				maybeCallback?: () => Promise<T>,
			) => {
				const callback =
					typeof configOrCallback === "function"
						? (configOrCallback as () => Promise<T>)
						: maybeCallback;
				return callback!();
			},
		};
		const workflow = new PdfWorkflow(
			{} as ExecutionContext,
			{
				BROWSER: {
					quickAction: async () =>
						new Response("<html>not a pdf</html>", { status: 200 }),
				},
				CONTENT: content,
			} as unknown as Env,
		);

		await expect(
			workflow.run(
				{
					payload: {
						slug: "showcase",
						origin: "https://evil.example",
						version: "abc123",
					},
					timestamp: new Date(),
					instanceId: "bad-origin",
				} as never,
				step as never,
			),
		).rejects.toThrow("Invalid PDF workflow payload");

		await expect(
			workflow.run(
				{
					payload: {
						slug: "showcase",
						origin: PDF_ORIGIN,
						version: "abc123",
					},
					timestamp: new Date(),
					instanceId: "bad-pdf",
				} as never,
				step as never,
			),
		).rejects.toThrow("non-PDF payload");
	});
});

describe("PDF queue", () => {
	it("starts a durable workflow per job and acks duplicates", async () => {
		const created: unknown[] = [];
		const acks: string[] = [];
		const env = {
			PDF_WORKFLOW: {
				create: async (options: { id: string }) => {
					if (
						created.some((item) => (item as { id: string }).id === options.id)
					) {
						throw new Error("instance already exists");
					}
					created.push(options);
					return { id: options.id };
				},
			},
		};
		const job = {
			slug: "showcase",
			origin: PDF_ORIGIN,
			version: "abc123",
		};
		const message = (id: string) => ({
			id,
			timestamp: new Date(),
			body: job,
			attempts: 1,
			ack: () => {
				acks.push(id);
			},
			retry: () => undefined,
		});

		await handlePdfQueue(
			{ messages: [message("m1"), message("m2")] } as never,
			env as unknown as Env,
		);

		expect(created).toEqual([
			{
				id: pdfWorkflowId("showcase", "abc123"),
				params: job,
			},
		]);
		expect(acks).toEqual(["m1", "m2"]);
	});

	it("acks invalid jobs without creating a workflow and retries transient errors", async () => {
		const acks: string[] = [];
		const retries: string[] = [];
		const created: unknown[] = [];
		const env = {
			PDF_WORKFLOW: {
				create: async (options: unknown) => {
					created.push(options);
					throw new Error("transient outage");
				},
			},
		};

		await handlePdfQueue(
			{
				messages: [
					{
						id: "bad",
						timestamp: new Date(),
						attempts: 1,
						body: {
							slug: "../evil",
							origin: "https://evil.example",
							version: "abc123",
						},
						ack: () => acks.push("bad"),
						retry: () => retries.push("bad"),
					},
					{
						id: "transient",
						timestamp: new Date(),
						attempts: 1,
						body: {
							slug: "showcase",
							origin: PDF_ORIGIN,
							version: "abc123",
						},
						ack: () => acks.push("transient"),
						retry: () => retries.push("transient"),
					},
				],
			} as never,
			env as unknown as Env,
		);

		expect(created).toHaveLength(1);
		expect(acks).toEqual(["bad"]);
		expect(retries).toEqual(["transient"]);
	});
});

describe("worker queue dispatch", () => {
	it("rejects queues other than me-slides-pdf", async () => {
		await expect(
			dispatchWorkerQueue(
				{
					queue: "content-events",
					messages: [],
				} as unknown as MessageBatch<unknown>,
				{} as Env,
			),
		).rejects.toThrow("unknown queue: content-events");
	});

	it("routes me-slides-pdf to the PDF workflow", async () => {
		const created: unknown[] = [];
		await dispatchWorkerQueue(
			{
				queue: PDF_QUEUE_NAME,
				messages: [
					{
						id: "1",
						timestamp: new Date(),
						attempts: 1,
						body: {
							slug: "showcase",
							origin: PDF_ORIGIN,
							version: "abc123",
						},
						ack() {},
						retry() {},
					},
				],
			} as unknown as MessageBatch<unknown>,
			{
				PDF_WORKFLOW: {
					create: async (options: unknown) => {
						created.push(options);
					},
				},
			} as unknown as Env,
		);
		expect(created).toEqual([
			{
				id: pdfWorkflowId("showcase", "abc123"),
				params: {
					slug: "showcase",
					origin: PDF_ORIGIN,
					version: "abc123",
				},
			},
		]);
	});
});
