import { ifNoneMatchHits } from "../discovery-cache.ts";
import { cancelBody, isHead } from "../http-utils.ts";
import {
	deckVersion,
	PDF_CACHE_CONTROL,
	PDF_ORIGIN,
	pdfCanonicalLinkHeader,
	pdfObjectKey,
	playerHtmlIsNoindex,
	type PdfJob,
} from "./pdf.ts";

function buildPdfHeaders(options: {
	slug: string;
	version: string;
	contentType: string;
	size: number;
	noindex: boolean;
}): Headers {
	const headers = new Headers({
		"content-type": options.contentType,
		"content-disposition": `inline; filename="${options.slug}.pdf"`,
		"content-length": String(options.size),
		etag: `"${options.version}"`,
		"cache-control": PDF_CACHE_CONTROL,
		Link: pdfCanonicalLinkHeader(PDF_ORIGIN, options.slug),
	});
	if (options.noindex) {
		headers.set("X-Robots-Tag", "noindex");
	}
	return headers;
}

function notModifiedPdfResponse(headers: Headers): Response {
	const next = new Headers(headers);
	next.delete("content-type");
	next.delete("content-length");
	next.delete("content-disposition");
	return new Response(null, { status: 304, headers: next });
}

function generatingPdfResponse(request: Request, slug: string): Response {
	return new Response(
		isHead(request)
			? null
			: JSON.stringify({ ok: true, status: "generating", slug }),
		{
			status: 202,
			headers: {
				"content-type": "application/json; charset=utf-8",
				"cache-control": "no-store",
				"retry-after": "3",
			},
		},
	);
}

export async function servePdf(
	request: Request,
	env: Env,
	slug: string,
): Promise<Response> {
	const headRequest = isHead(request);
	const page = await env.ASSETS.fetch(
		new URL(`/slides/${slug}/index.html`, request.url),
	);
	if (!page.ok) {
		if (headRequest) {
			await cancelBody(page);
			return new Response(null, {
				status: page.status,
				statusText: page.statusText,
				headers: page.headers,
			});
		}
		return new Response(page.body, {
			status: page.status,
			statusText: page.statusText,
			headers: page.headers,
		});
	}

	const source = await page.text();
	const version = await deckVersion(source);
	const key = pdfObjectKey(slug);
	const etag = `"${version}"`;
	const noindex = playerHtmlIsNoindex(source);

	if (headRequest) {
		const storedHead = await env.CONTENT.head(key);
		if (storedHead && storedHead.customMetadata?.version === version) {
			const headers = buildPdfHeaders({
				slug,
				version,
				contentType: storedHead.httpMetadata?.contentType ?? "application/pdf",
				size: storedHead.size,
				noindex,
			});
			if (ifNoneMatchHits(request.headers.get("If-None-Match"), etag)) {
				return notModifiedPdfResponse(headers);
			}
			return new Response(null, { status: 200, headers });
		}
		// HEAD is safe/idempotent: report generating status without enqueueing side effects.
		return generatingPdfResponse(request, slug);
	}

	const stored = await env.CONTENT.get(key);
	if (stored && stored.customMetadata?.version === version) {
		const headers = buildPdfHeaders({
			slug,
			version,
			contentType: stored.httpMetadata?.contentType ?? "application/pdf",
			size: stored.size,
			noindex,
		});
		if (ifNoneMatchHits(request.headers.get("If-None-Match"), etag)) {
			await cancelBody(stored);
			return notModifiedPdfResponse(headers);
		}
		return new Response(stored.body, { headers });
	}
	if (stored) {
		await cancelBody(stored);
	}

	const job: PdfJob = {
		slug,
		origin: PDF_ORIGIN,
		version,
	};
	await env.PDF_QUEUE.send(job);
	return generatingPdfResponse(request, slug);
}
