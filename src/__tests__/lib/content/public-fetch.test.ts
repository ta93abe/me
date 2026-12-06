import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it, vi } from "vitest";

import { DEFAULT_EMBED_FAVICON, resolveFavicon } from "@/lib/content/favicon";
import { fetchLinkCard } from "@/lib/content/link-card";
import {
	fetchPublicUrl,
	readLimitedBody,
	readLimitedPrefix,
} from "@/lib/content/public-fetch";

const contentLibDir = join(
	dirname(fileURLToPath(import.meta.url)),
	"../../../lib/content",
);

function streamOf(chunks: Uint8Array[], onCancel?: () => void): ReadableStream {
	let index = 0;
	return new ReadableStream({
		pull(controller) {
			if (index < chunks.length) {
				controller.enqueue(chunks[index]);
				index += 1;
				return;
			}
			controller.close();
		},
		cancel() {
			onCancel?.();
		},
	});
}

describe("public-fetch helpers", () => {
	it("refuses private/loopback URLs and redirects to private hosts", async () => {
		const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
			if (String(input) === "https://example.com/start") {
				return new Response(null, {
					status: 302,
					headers: { location: "https://127.0.0.1/secret" },
				});
			}
			return new Response("secret", { status: 200 });
		});

		await expect(
			fetchPublicUrl("https://169.254.169.254/latest", fetchImpl, {}),
		).resolves.toBeUndefined();
		expect(fetchImpl).not.toHaveBeenCalled();

		await expect(
			fetchPublicUrl("https://example.com/start", fetchImpl, {}),
		).resolves.toBeUndefined();
		expect(fetchImpl).toHaveBeenCalledTimes(1);
	});

	it("cancels oversized bodies without reading past maxBytes", async () => {
		let canceled = false;
		const body = streamOf(
			[new Uint8Array(10), new Uint8Array(10), new Uint8Array(10)],
			() => {
				canceled = true;
			},
		);
		const response = new Response(body, { status: 200 });

		await expect(readLimitedBody(response, 15)).resolves.toBeUndefined();
		expect(canceled).toBe(true);
	});

	it("reads at most maxBytes for readLimitedPrefix and cancels the rest", async () => {
		let canceled = false;
		const body = streamOf(
			[
				new TextEncoder().encode("0123456789"),
				new TextEncoder().encode("abcdefghij"),
				new TextEncoder().encode("should-not-read"),
			],
			() => {
				canceled = true;
			},
		);
		const response = new Response(body, { status: 200 });

		const prefix = await readLimitedPrefix(response, 14);
		expect(new TextDecoder().decode(prefix)).toBe("0123456789abcd");
		expect(canceled).toBe(true);
	});
});

describe("favicon & link-card SSRF guards", () => {
	it("refuses loopback/private favicon candidates and redirects", async () => {
		const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
			const href = String(input);
			if (href === "https://example.com/icon.png") {
				return new Response(null, {
					status: 302,
					headers: { location: "https://127.0.0.1/admin.png" },
				});
			}
			return new Response("not found", { status: 404 });
		});

		await expect(
			resolveFavicon("example.com", {
				fetch: fetchImpl,
				candidates: [
					"https://127.0.0.1/local.png",
					"https://169.254.169.254/meta.png",
					"https://example.com/icon.png",
				],
			}),
		).resolves.toBe(DEFAULT_EMBED_FAVICON);

		const requested = fetchImpl.mock.calls.map(([input]) => String(input));
		expect(requested).not.toContain("https://127.0.0.1/local.png");
		expect(requested).not.toContain("https://127.0.0.1/admin.png");
		expect(requested).not.toContain("https://169.254.169.254/meta.png");
	});

	it("refuses link-card redirects to private hosts", async () => {
		const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
			if (String(input) === "https://example.com/post") {
				return new Response(null, {
					status: 302,
					headers: { location: "http://127.0.0.1:8080/internal" },
				});
			}
			return new Response("<title>Internal Secret</title>", {
				headers: { "content-type": "text/html" },
			});
		});

		const card = await fetchLinkCard("https://example.com/post", {
			fetch: fetchImpl,
		});
		expect(card.title).toBe("example.com");
		expect(fetchImpl).toHaveBeenCalledTimes(1);
	});
});

describe("content fetch invariant", () => {
	it('forbids redirect: "follow" in src/lib/content/*.ts', () => {
		const files = readdirSync(contentLibDir).filter((file) =>
			file.endsWith(".ts"),
		);
		const offenders: string[] = [];
		for (const file of files) {
			const source = readFileSync(join(contentLibDir, file), "utf8");
			if (/redirect\s*:\s*["']follow["']/.test(source)) {
				offenders.push(file);
			}
		}
		expect(
			offenders,
			'src/lib/content/*.ts で redirect: "follow" を使わず、src/lib/content/public-fetch.ts の fetchPublicUrl を使って各ホップの公開 URL 検証を行ってください',
		).toEqual([]);
	});
});
