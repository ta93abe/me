import { isPublicHttpUrl } from "./link-url.ts";

export const EMBED_USER_AGENT =
	"Mozilla/5.0 (compatible; ta93abe-ogp/1.0; +https://ta93abe.com)";

const DEFAULT_MAX_REDIRECTS = 5;

export type FetchPublicOptions = {
	httpsOnly?: boolean;
	maxRedirects?: number;
};

export type PublicFetchResult = {
	response: Response;
	url: string;
};

export function publicHttpHref(
	value: string,
	base?: string,
): string | undefined {
	try {
		const url = new URL(value, base);
		if (!isPublicHttpUrl(url)) {
			return undefined;
		}
		return url.href;
	} catch {
		return undefined;
	}
}

export function publicHttpsHref(
	value: string,
	base?: string,
): string | undefined {
	try {
		const url = new URL(value, base);
		if (url.protocol !== "https:" || !isPublicHttpUrl(url)) {
			return undefined;
		}
		return url.href;
	} catch {
		return undefined;
	}
}

function isRedirectStatus(status: number): boolean {
	return (
		status === 301 ||
		status === 302 ||
		status === 303 ||
		status === 307 ||
		status === 308
	);
}

/**
 * 公開 URL（デフォルトは HTTPS のみ）へ redirect: "manual" でアクセスし、
 * 各ホップのリダイレクト先も公開 URL であることを検証する。
 */
export async function fetchPublicUrl(
	url: string,
	fetchImpl: typeof fetch,
	init: RequestInit,
	options: FetchPublicOptions = {},
): Promise<PublicFetchResult | undefined> {
	const validate =
		options.httpsOnly === false ? publicHttpHref : publicHttpsHref;
	const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
	let href: string | undefined = url;

	for (let hop = 0; hop <= maxRedirects; hop += 1) {
		const parsed = href ? validate(href) : undefined;
		if (!parsed) {
			return undefined;
		}
		const response = await fetchImpl(parsed, {
			...init,
			redirect: "manual",
		});
		if (!isRedirectStatus(response.status)) {
			return { response, url: response.url || parsed };
		}
		const location = response.headers.get("location");
		await response.body?.cancel();
		if (!location || hop === maxRedirects) {
			return undefined;
		}
		href = validate(location, parsed);
	}
	return undefined;
}

/**
 * レスポンス本文を maxBytes 上限で読み取る。上限超過・空本文は undefined を返す。
 */
export async function readLimitedBody(
	response: Response,
	maxBytes: number,
): Promise<Uint8Array | undefined> {
	const lengthHeader = response.headers.get("content-length");
	if (lengthHeader) {
		const length = Number(lengthHeader);
		if (!Number.isFinite(length) || length <= 0 || length > maxBytes) {
			await response.body?.cancel();
			return undefined;
		}
	}

	if (!response.body) {
		const bytes = new Uint8Array(await response.arrayBuffer());
		if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
			return undefined;
		}
		return bytes;
	}

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			if (!value?.byteLength) {
				continue;
			}
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				return undefined;
			}
			chunks.push(value);
		}
	} catch {
		await reader.cancel().catch(() => undefined);
		return undefined;
	}

	if (total === 0) {
		return undefined;
	}

	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

/**
 * レスポンス本文の先頭最大 maxBytes だけをストリームから読み取り、残りは破棄する。
 */
export async function readLimitedPrefix(
	response: Response,
	maxBytes: number,
): Promise<Uint8Array> {
	if (!response.body) {
		const bytes = new Uint8Array(await response.arrayBuffer());
		return bytes.byteLength > maxBytes ? bytes.subarray(0, maxBytes) : bytes;
	}

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (total < maxBytes) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			if (!value?.byteLength) {
				continue;
			}
			const remaining = maxBytes - total;
			if (value.byteLength >= remaining) {
				chunks.push(value.subarray(0, remaining));
				total += remaining;
				await reader.cancel();
				break;
			}
			chunks.push(value);
			total += value.byteLength;
		}
	} catch {
		await reader.cancel().catch(() => undefined);
	}

	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}
