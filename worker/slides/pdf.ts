import { isPlainObject } from "../http-utils.ts";
import { SITE_URL } from "../site-constants.ts";

export { htmlHasNoindex as playerHtmlIsNoindex } from "../html-robots.ts";

export type PdfJob = {
	slug: string;
	origin: string;
	version: string;
};

export const PDF_ORIGIN = SITE_URL;
export const PDF_QUEUE_NAME = "me-slides-pdf";

export const PDF_PAGE = {
	width: "13.333in",
	height: "7.5in",
} as const;

export const PDF_QUICK_ACTION = {
	cacheTTL: 0,
	emulateMediaType: "print",
	gotoOptions: {
		waitUntil: "networkidle0" as const,
		timeout: 45_000,
	},
	waitForSelector: {
		selector: "[data-print-ready]",
		visible: true as const,
	},
	viewport: {
		width: 1920,
		height: 1080,
	},
	pdfOptions: {
		printBackground: true,
		preferCSSPageSize: true,
		width: PDF_PAGE.width,
		height: PDF_PAGE.height,
		margin: {
			top: 0,
			right: 0,
			bottom: 0,
			left: 0,
		},
	},
};

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERSION_PATTERN = /^[a-z0-9_-]{1,64}$/i;
const PDF_PATH = /^\/slides\/([^/]+)\.pdf$/;
const DECK_PATH = /^\/slides\/([^/]+)$/;
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // "%PDF-"

export function isValidPdfJob(value: unknown): value is PdfJob {
	if (!isPlainObject(value)) {
		return false;
	}
	return (
		typeof value.slug === "string" &&
		SLUG_PATTERN.test(value.slug) &&
		value.origin === PDF_ORIGIN &&
		typeof value.version === "string" &&
		VERSION_PATTERN.test(value.version)
	);
}

export function isPdfBytes(bytes: ArrayBuffer | Uint8Array): boolean {
	const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	if (view.byteLength < PDF_MAGIC.length) {
		return false;
	}
	return PDF_MAGIC.every((byte, index) => view[index] === byte);
}

export function pdfObjectKey(slug: string): string {
	return `derived/slides/pdf/${slug}.pdf`;
}

export function pdfStagingKey(slug: string, version: string): string {
	return `derived/slides/pdf/${slug}.${version}.partial`;
}

export function pdfWorkflowId(slug: string, version: string): string {
	const id = `pdf-${slug}-${version}`;
	return id.length <= 64 ? id : `pdf-${version}-${slug}`.slice(0, 64);
}

export const PDF_CACHE_CONTROL = "public, max-age=86400, must-revalidate";

export function printDeckUrl(origin: string, slug: string): string {
	return `${origin.replace(/\/$/, "")}/slides/${slug}/print/`;
}

export function playerDeckUrl(origin: string, slug: string): string {
	return `${origin.replace(/\/$/, "")}/slides/${slug}/`;
}

export function pdfPublicUrl(origin: string, slug: string): string {
	return `${origin.replace(/\/$/, "")}/slides/${slug}.pdf`;
}

export function pdfCanonicalLinkHeader(origin: string, slug: string): string {
	return `<${playerDeckUrl(origin, slug)}>; rel="canonical"`;
}

export function parseSlidePdfSlug(pathname: string): string | null {
	const match = PDF_PATH.exec(pathname);
	if (!match) {
		return null;
	}
	const slug = match[1];
	return SLUG_PATTERN.test(slug) ? slug : null;
}

export function parseSlideDeckSlug(pathname: string): string | null {
	const match = DECK_PATH.exec(pathname);
	if (!match) {
		return null;
	}
	const slug = match[1];
	return SLUG_PATTERN.test(slug) ? slug : null;
}

export async function deckVersion(html: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(html),
	);
	return [...new Uint8Array(digest)]
		.map((byte) => byte.toString(16).padStart(2, "0"))
		.join("")
		.slice(0, 16);
}

export function isAlreadyExistsError(error: unknown): boolean {
	return error instanceof Error && /already exists/i.test(error.message);
}

type CacheStore = { default: Cache };

export async function purgePdfCache(url: string): Promise<void> {
	if (typeof caches === "undefined") {
		return;
	}
	await (caches as unknown as CacheStore).default.delete(url);
}

export function isPrintQuery(value: string | null | undefined): boolean {
	return (
		value !== undefined &&
		value !== null &&
		value !== "" &&
		value !== "0" &&
		value !== "false"
	);
}
