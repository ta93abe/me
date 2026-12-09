export const DEFAULT_MAX_JSON_BODY_BYTES = 65_536;

export function normalizePathname(pathname: string): string {
	return pathname.replace(/\/+$/, "") || "/";
}

export function isHead(request: Request): boolean {
	return request.method.toUpperCase() === "HEAD";
}

export function isHtmlContentType(value: string | null): boolean {
	return (value ?? "").toLowerCase().includes("text/html");
}

export function appendHeaderToken(value: string | null, token: string): string {
	if (!value) {
		return token;
	}

	const tokens = value
		.split(",")
		.map((part) => part.trim().toLowerCase())
		.filter(Boolean);

	return tokens.includes(token.toLowerCase()) ? value : `${value}, ${token}`;
}

function parseQuality(params: string[]): number {
	for (const rawParam of params) {
		const [rawKey, rawVal] = rawParam.split("=");
		if (rawKey?.trim().toLowerCase() !== "q") {
			continue;
		}
		const parsed = Number(rawVal?.trim());
		if (Number.isNaN(parsed)) {
			return 0;
		}
		return Math.max(0, Math.min(1, parsed));
	}
	return 1;
}

/**
 * Check whether an HTTP `Accept` header explicitly accepts `target` with `q > 0`.
 */
export function acceptsMediaType(
	acceptHeader: string | null,
	target: string,
): boolean {
	if (!acceptHeader) {
		return false;
	}

	const normalizedTarget = target.trim().toLowerCase();
	for (const part of acceptHeader.split(",")) {
		const [rawType, ...params] = part.split(";");
		const mediaType = rawType?.trim().toLowerCase() ?? "";
		if (mediaType !== normalizedTarget) {
			continue;
		}
		if (parseQuality(params) > 0) {
			return true;
		}
	}

	return false;
}

export function isJsonContentType(contentType: string | null): boolean {
	if (!contentType) {
		return false;
	}
	const mediaType = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
	return mediaType === "application/json";
}

export type BoundedJsonResult =
	| { ok: true; value: unknown }
	| {
			ok: false;
			reason: "unsupported_media_type" | "payload_too_large" | "parse_error";
	  };

export async function readTextUpToBytes(
	stream: ReadableStream<Uint8Array>,
	maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; reason: "too_large" }> {
	const reader = stream.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel().catch(() => undefined);
				return { ok: false, reason: "too_large" };
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}

	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}

	return { ok: true, text: new TextDecoder().decode(merged) };
}

export async function readBoundedJsonBody(
	request: Request,
	maxBytes: number = DEFAULT_MAX_JSON_BODY_BYTES,
): Promise<BoundedJsonResult> {
	if (!isJsonContentType(request.headers.get("Content-Type"))) {
		await cancelBody(request);
		return { ok: false, reason: "unsupported_media_type" };
	}

	const contentLengthHeader = request.headers.get("Content-Length");
	if (contentLengthHeader !== null) {
		const contentLength = Number(contentLengthHeader);
		if (Number.isFinite(contentLength) && contentLength > maxBytes) {
			await cancelBody(request);
			return { ok: false, reason: "payload_too_large" };
		}
	}

	let text: string;
	if (request.body) {
		const read = await readTextUpToBytes(request.body, maxBytes);
		if (!read.ok) {
			return { ok: false, reason: "payload_too_large" };
		}
		text = read.text;
	} else {
		text = await request.text();
		if (new TextEncoder().encode(text).byteLength > maxBytes) {
			return { ok: false, reason: "payload_too_large" };
		}
	}

	try {
		return { ok: true, value: JSON.parse(text) as unknown };
	} catch {
		return { ok: false, reason: "parse_error" };
	}
}

export type JsonRpcId = string | number | null;

export function isValidJsonRpcId(value: unknown): value is JsonRpcId {
	return (
		value === null ||
		typeof value === "string" ||
		(typeof value === "number" && Number.isFinite(value))
	);
}

export function isPlainObject(
	value: unknown,
): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function cancelBody(
	target: { body?: ReadableStream<Uint8Array> | null } | null | undefined,
): Promise<void> {
	if (!target?.body) {
		return;
	}
	try {
		await target.body.cancel();
	} catch {
		// Body may already be locked or disturbed; ignore cleanup errors.
	}
}

export function logStructuredError(
	event: string,
	fields: Record<string, unknown>,
): void {
	console.error(
		JSON.stringify({
			level: "error",
			event,
			...fields,
		}),
	);
}
