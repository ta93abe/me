import { isPublicHttpUrl } from "./link-url.ts";

const DEFAULT_MAX_REDIRECTS = 5;

export type SafeFetchOptions = {
	httpsOnly?: boolean;
	maxRedirects?: number;
};

export type SafeFetchResult = {
	response: Response;
	finalUrl: string;
};

function isRedirectStatus(status: number): boolean {
	return (
		status === 301 ||
		status === 302 ||
		status === 303 ||
		status === 307 ||
		status === 308
	);
}

export function resolvePublicUrl(
	value: string,
	base?: string,
	httpsOnly = false,
): string | undefined {
	try {
		const url = new URL(value, base);
		if (httpsOnly && url.protocol !== "https:") {
			return undefined;
		}
		if (!isPublicHttpUrl(url)) {
			return undefined;
		}
		return url.href;
	} catch {
		return undefined;
	}
}

export async function fetchPublicUrl(
	url: string,
	fetchImpl: typeof fetch,
	init: RequestInit,
	options: SafeFetchOptions = {},
): Promise<SafeFetchResult | undefined> {
	const httpsOnly = options.httpsOnly ?? false;
	const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
	let href: string | undefined = url;

	for (let hop = 0; hop <= maxRedirects; hop += 1) {
		const parsed = href
			? resolvePublicUrl(href, undefined, httpsOnly)
			: undefined;
		if (!parsed) {
			return undefined;
		}
		const response = await fetchImpl(parsed, {
			...init,
			redirect: "manual",
		});
		if (!isRedirectStatus(response.status)) {
			return { response, finalUrl: parsed };
		}
		const location = response.headers.get("location");
		await response.body?.cancel();
		if (!location || hop === maxRedirects) {
			return undefined;
		}
		href = resolvePublicUrl(location, parsed, httpsOnly);
	}
	return undefined;
}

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
 * HTML 等の先頭 maxBytes だけを読み取り、超過分はストリームをキャンセルする。
 * 巨大なページでも `<head>` の OGP を取りつつメモリ消費を抑える。
 */
export async function readTextPrefix(
	response: Response,
	maxBytes: number,
): Promise<string> {
	if (!response.body) {
		return (await response.text()).slice(0, maxBytes);
	}

	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let total = 0;
	let out = "";
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			if (!value?.byteLength) {
				continue;
			}
			const remaining = maxBytes - total;
			if (value.byteLength >= remaining) {
				out += decoder.decode(value.subarray(0, remaining), { stream: false });
				await reader.cancel();
				return out;
			}
			out += decoder.decode(value, { stream: true });
			total += value.byteLength;
		}
		out += decoder.decode();
		return out;
	} catch {
		await reader.cancel().catch(() => undefined);
		return "";
	}
}
