import { isHtmlContentType } from "./http-utils.ts";

const HEAD_SCAN_LIMIT = 100_000;
const HEAD_END_PATTERN = /<\/head>/i;
const HTML_COMMENT_PATTERN = /<!--[\s\S]*?-->/g;

const CSP_META_TAG =
	/<meta\s+[^>]*http-equiv\s*=\s*["']content-security-policy["'][^>]*>/i;
const CONTENT_DOUBLE_QUOTED = /\scontent\s*=\s*"([^"]*)"/i;
const CONTENT_SINGLE_QUOTED = /\scontent\s*=\s*'([^']*)'/i;

function unescapeHtmlAttr(value: string): string {
	return value
		.replaceAll("&quot;", '"')
		.replaceAll("&#34;", '"')
		.replaceAll("&#x22;", '"')
		.replaceAll("&#X22;", '"')
		.replaceAll("&apos;", "'")
		.replaceAll("&#39;", "'")
		.replaceAll("&#x27;", "'")
		.replaceAll("&#X27;", "'")
		.replaceAll("&amp;", "&");
}

function contentAttrValue(tag: string): string | null {
	const doubleQuoted = tag.match(CONTENT_DOUBLE_QUOTED);
	if (doubleQuoted?.[1] !== undefined) {
		return unescapeHtmlAttr(doubleQuoted[1]);
	}
	const singleQuoted = tag.match(CONTENT_SINGLE_QUOTED);
	if (singleQuoted?.[1] !== undefined) {
		return unescapeHtmlAttr(singleQuoted[1]);
	}
	return null;
}

function headPrefix(html: string): string {
	const end = html.search(HEAD_END_PATTERN);
	const slice =
		end === -1
			? html.slice(0, HEAD_SCAN_LIMIT)
			: html.slice(0, Math.min(end + "</head>".length, HEAD_SCAN_LIMIT));
	return slice.replace(HTML_COMMENT_PATTERN, "");
}

/**
 * Astro が prerender HTML に埋め込む CSP meta からポリシー文字列を取る。
 * ハッシュはページごとに違うので、固定値ではなく HTML 側を正本にする。
 */
export function extractCspFromHtml(html: string): string | null {
	const tag = headPrefix(html).match(CSP_META_TAG)?.[0];
	if (!tag) {
		return null;
	}
	const content = contentAttrValue(tag);
	const sanitized = content?.replace(/[\r\n]+/g, " ").trim();
	return sanitized ? sanitized : null;
}

/**
 * prerender 面は Astro が CSP を meta にしか出さない。
 * HTTP ヘッダの方が強く、`/` など静的 HTML を SSR 面と揃える。
 * 既にヘッダがある応答（blog など）はそのまま返す。
 */
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

async function readHeadAndStream(body: ReadableStream<Uint8Array>): Promise<{
	prefix: string;
	stream: ReadableStream<Uint8Array>;
}> {
	const reader = body.getReader();
	const decoder = new TextDecoder("utf-8", { fatal: false });
	const buffered: Uint8Array[] = [];
	let decoded = "";
	let totalBytes = 0;
	let finished = false;

	while (totalBytes < HEAD_SCAN_LIMIT) {
		const { done, value } = await reader.read();
		if (done) {
			finished = true;
			break;
		}
		buffered.push(value);
		totalBytes += value.byteLength;
		decoded += decoder.decode(value, { stream: true });
		if (HEAD_END_PATTERN.test(decoded)) {
			break;
		}
	}
	decoded += decoder.decode();

	if (finished) {
		reader.releaseLock();
	}

	let index = 0;
	const stream = new ReadableStream<Uint8Array>({
		async pull(controller) {
			if (index < buffered.length) {
				controller.enqueue(buffered[index++]);
				if (finished && index >= buffered.length) {
					controller.close();
				}
				return;
			}
			if (finished) {
				controller.close();
				return;
			}
			const { done, value } = await reader.read();
			if (done) {
				finished = true;
				reader.releaseLock();
				controller.close();
				return;
			}
			controller.enqueue(value);
		},
		async cancel(reason) {
			if (!finished) {
				finished = true;
				try {
					await reader.cancel(reason);
				} finally {
					reader.releaseLock();
				}
			}
		},
	});

	return { prefix: decoded, stream };
}

export async function promoteHtmlCspHeader(
	response: Response,
): Promise<Response> {
	// 本文のない応答（304 など）は作り直せない（new Response が例外になる）ので、そのまま返す。
	if (response.body === null || NULL_BODY_STATUSES.has(response.status)) {
		return response;
	}
	// 404 ページ（assets の not_found_handling）も HTML なので昇格する。
	// しないと後段で Worker 用の default-src 'none' が付き、CSS まで止まる。
	if (response.headers.has("Content-Security-Policy")) {
		return response;
	}
	if (!isHtmlContentType(response.headers.get("Content-Type"))) {
		return response;
	}

	const { prefix, stream } = await readHeadAndStream(response.body);
	const csp = extractCspFromHtml(prefix);
	if (!csp) {
		return new Response(stream, {
			status: response.status,
			statusText: response.statusText,
			headers: response.headers,
		});
	}

	const headers = new Headers(response.headers);
	headers.set("Content-Security-Policy", csp);
	return new Response(stream, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}
