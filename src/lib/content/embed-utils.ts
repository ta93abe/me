export function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

export function nonEmpty(value: unknown): string | undefined {
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function withHttps(raw: string): string {
	return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

export function safeHttpHref(raw: string): string | undefined {
	try {
		const url = new URL(raw.trim());
		if (url.protocol !== "http:" && url.protocol !== "https:") {
			return undefined;
		}
		return url.href;
	} catch {
		return undefined;
	}
}

export function httpsUrl(value: unknown, base?: string): string | undefined {
	if (typeof value !== "string" || value.length === 0) {
		return undefined;
	}
	try {
		const url = new URL(value, base);
		if (url.protocol !== "https:") {
			return undefined;
		}
		return url.href;
	} catch {
		return undefined;
	}
}

export async function readJson(
	fetchImpl: typeof fetch,
	url: string,
	timeoutMs: number,
): Promise<unknown> {
	const response = await fetchImpl(url, {
		headers: { accept: "application/json" },
		signal: AbortSignal.timeout(timeoutMs),
	});
	if (!response.ok) {
		await response.body?.cancel();
		return null;
	}
	const contentType = response.headers.get("content-type") ?? "";
	if (!contentType.includes("json")) {
		await response.body?.cancel();
		return null;
	}
	return response.json();
}
