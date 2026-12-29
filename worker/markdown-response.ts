import { htmlHasNoindex } from "./html-robots.ts";
import { htmlToAgentMarkdown } from "./html-to-markdown.ts";
import {
	acceptsMediaType,
	appendHeaderToken,
	cancelBody,
	isHtmlContentType,
	readTextUpToBytes,
} from "./http-utils.ts";

export { appendHeaderToken, isHtmlContentType };

export const MARKDOWN_CONTENT_TYPE = "text/markdown; charset=utf-8";
export const MAX_HTML_BYTES_FOR_MARKDOWN = 2_097_152;

const BODY_HEADERS_TO_DROP = [
	"Content-Encoding",
	"Content-Range",
	"Transfer-Encoding",
	"ETag",
	"Last-Modified",
	"Content-Security-Policy",
] as const;

export function acceptsMarkdown(request: Request): boolean {
	return acceptsMediaType(request.headers.get("Accept"), "text/markdown");
}

export function htmlOriginRequest(request: Request): Request {
	if (!acceptsMarkdown(request)) {
		return request;
	}
	const headers = new Headers(request.headers);
	headers.set("Accept", "text/html");
	headers.delete("If-None-Match");
	headers.delete("If-Modified-Since");
	return new Request(request.url, {
		method: "GET",
		headers,
	});
}

export function withAcceptVary(response: Response): Response {
	const contentType = response.headers.get("Content-Type") ?? "";
	if (
		!isHtmlContentType(contentType) &&
		!contentType.toLowerCase().includes("text/markdown")
	) {
		return response;
	}
	const headers = new Headers(response.headers);
	headers.set("Vary", appendHeaderToken(headers.get("Vary"), "Accept"));
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

export async function markdownResponseFromHtml(
	request: Request,
	htmlResponse: Response,
	options: { contentSignal?: string } = {},
): Promise<Response | null> {
	if (!acceptsMarkdown(request) || !htmlResponse.ok) {
		return null;
	}
	if (!isHtmlContentType(htmlResponse.headers.get("Content-Type"))) {
		return null;
	}

	const contentLengthHeader = htmlResponse.headers.get("Content-Length");
	if (contentLengthHeader !== null) {
		const contentLength = Number(contentLengthHeader);
		if (
			Number.isFinite(contentLength) &&
			contentLength > MAX_HTML_BYTES_FOR_MARKDOWN
		) {
			return null;
		}
	}

	const cloned = htmlResponse.clone();
	let html: string;
	if (cloned.body) {
		const read = await readTextUpToBytes(
			cloned.body,
			MAX_HTML_BYTES_FOR_MARKDOWN,
		);
		if (!read.ok) {
			return null;
		}
		html = read.text;
	} else {
		html = await cloned.text();
		if (
			new TextEncoder().encode(html).byteLength > MAX_HTML_BYTES_FOR_MARKDOWN
		) {
			return null;
		}
	}

	await cancelBody(htmlResponse);

	const converted = htmlToAgentMarkdown(html);
	const headers = new Headers(htmlResponse.headers);
	for (const name of BODY_HEADERS_TO_DROP) {
		headers.delete(name);
	}
	headers.set("Content-Type", MARKDOWN_CONTENT_TYPE);
	headers.set("Vary", appendHeaderToken(headers.get("Vary"), "Accept"));
	headers.set("X-Markdown-Tokens", String(converted.markdownTokens));
	headers.set("X-Original-Tokens", String(converted.originalTokens));
	if (htmlHasNoindex(html) && !headers.has("X-Robots-Tag")) {
		headers.set("X-Robots-Tag", "noindex");
	}
	if (options.contentSignal && !headers.has("Content-Signal")) {
		headers.set("Content-Signal", options.contentSignal);
	}
	const body = converted.markdown;
	headers.set(
		"Content-Length",
		String(new TextEncoder().encode(body).byteLength),
	);

	return new Response(request.method.toUpperCase() === "HEAD" ? null : body, {
		status: htmlResponse.status,
		statusText: htmlResponse.statusText,
		headers,
	});
}

export async function negotiateHtmlMarkdown(
	request: Request,
	htmlResponse: Response,
	options: { contentSignal?: string } = {},
): Promise<Response> {
	return (
		(await markdownResponseFromHtml(request, htmlResponse, options)) ??
		withAcceptVary(htmlResponse)
	);
}
