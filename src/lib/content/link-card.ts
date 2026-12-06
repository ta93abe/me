import { parse, type HTMLElement } from "node-html-parser";

import { escapeHtml, safeHttpHref } from "./embed-utils.ts";
import {
	firstPartyFaviconSrc,
	resolveFavicon,
	staticFaviconForDomain,
	type FaviconCache,
} from "./favicon.ts";
import { parseLinkUrl } from "./link-url.ts";
import {
	firstPartyOgImageSrc,
	resolveOgImage,
	type OgImageCache,
} from "./og-image.ts";
import {
	fetchPublicUrl,
	readTextPrefix,
	resolvePublicUrl,
} from "./safe-fetch.ts";

const FETCH_TIMEOUT_MS = 2500;
const MAX_HTML_BYTES = 512_000;
const USER_AGENT =
	"Mozilla/5.0 (compatible; ta93abe-ogp/1.0; +https://ta93abe.com)";

export type LinkCardData = {
	href: string;
	title: string;
	description: string;
	image?: string;
	domain: string;
	favicon: string;
};

export type LinkCardFetchOptions = {
	fetch?: typeof fetch;
	favicons?: FaviconCache;
	ogImages?: OgImageCache;
	ogRetryDelayMs?: number;
};

function collapseText(value: string): string {
	return value
		.replace(/<[^>]*>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function displayDomain(href: string): string {
	try {
		return new URL(href).hostname.replace(/^www\./, "");
	} catch {
		return href;
	}
}

export function fallbackLinkCard(href: string): LinkCardData {
	const domain = displayDomain(href);
	return {
		href,
		title: domain,
		description: "",
		domain,
		favicon: staticFaviconForDomain(domain),
	};
}

function publicHttpsUrl(
	value: string | undefined,
	base: string,
): string | undefined {
	if (!value) {
		return undefined;
	}
	return resolvePublicUrl(value, base, true);
}

function metaContent(root: HTMLElement, property: string): string {
	const element = root.querySelector(
		`meta[property="${property}"], meta[name="${property}"]`,
	);
	return collapseText(element?.getAttribute("content") ?? "");
}

function iconHref(root: HTMLElement, base: string): string | undefined {
	for (const link of root.querySelectorAll("link[rel]")) {
		const rel = (link.getAttribute("rel") ?? "").toLowerCase();
		if (!/\bicon\b/.test(rel) && rel !== "apple-touch-icon") {
			continue;
		}
		const href = publicHttpsUrl(link.getAttribute("href") ?? undefined, base);
		if (href) {
			return href;
		}
	}
	return undefined;
}

function fromHtml(href: string, html: string, base: string): LinkCardData {
	const fallback = fallbackLinkCard(href);
	const root = parse(html);
	const title =
		metaContent(root, "og:title") ||
		metaContent(root, "twitter:title") ||
		collapseText(root.querySelector("title")?.textContent ?? "") ||
		fallback.title;
	const description =
		metaContent(root, "og:description") ||
		metaContent(root, "twitter:description") ||
		metaContent(root, "description");
	const image =
		publicHttpsUrl(metaContent(root, "og:image:secure_url"), base) ??
		publicHttpsUrl(metaContent(root, "og:image"), base) ??
		publicHttpsUrl(metaContent(root, "twitter:image"), base);

	return {
		href,
		title: title.slice(0, 200),
		description: description.slice(0, 300),
		image,
		domain: fallback.domain,
		favicon: iconHref(root, base) ?? "",
	};
}

export function linkCardHtml(card: LinkCardData): string {
	const title = escapeHtml(card.title);
	const description = card.description
		? `<span class="embed-card-description">${escapeHtml(card.description)}</span>`
		: "";
	const faviconSrc = firstPartyFaviconSrc(card.favicon, card.domain);
	const favicon = faviconSrc
		? `<img class="embed-card-favicon" src="${escapeHtml(faviconSrc)}" alt="" width="16" height="16" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`
		: "";
	const image = firstPartyOgImageSrc(card.image);
	const thumb = image
		? `<span class="embed-card-thumb"><img src="${escapeHtml(image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></span>`
		: "";
	const noImage = image ? "" : " embed-card-no-image";
	const body = `<span class="embed-card-body"><span class="embed-card-title">${title}</span>${description}<span class="embed-card-site">${favicon}<span class="embed-card-domain">${escapeHtml(card.domain)}</span></span></span>${thumb}`;
	const safeHref = safeHttpHref(card.href);
	if (!safeHref) {
		return `<span class="embed-card${noImage}">${body}</span>\n`;
	}

	return `<a class="embed-card${noImage}" href="${escapeHtml(safeHref)}" rel="noopener noreferrer" target="_blank">${body}</a>\n`;
}

export async function fetchLinkCard(
	url: string,
	options: LinkCardFetchOptions = {},
): Promise<LinkCardData> {
	const parsed = parseLinkUrl(url);
	const href = parsed?.href ?? url;
	const fallback = fallbackLinkCard(href);
	if (!parsed) {
		return fallback;
	}

	const fetchImpl = options.fetch ?? fetch;
	try {
		const fetched = await fetchPublicUrl(href, fetchImpl, {
			headers: {
				accept: "text/html,application/xhtml+xml",
				"accept-language": "ja,en;q=0.8",
				"user-agent": USER_AGENT,
			},
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
		});
		if (!fetched) {
			return fallback;
		}
		const { response, finalUrl } = fetched;
		if (!response.ok) {
			await response.body?.cancel();
			return fallback;
		}
		const contentType = response.headers.get("content-type") ?? "";
		if (contentType && !contentType.includes("html")) {
			await response.body?.cancel();
			return fallback;
		}
		const html = await readTextPrefix(response, MAX_HTML_BYTES);
		const base = response.url || finalUrl;
		const card = fromHtml(href, html, base);
		const [image, favicon] = await Promise.all([
			card.image
				? resolveOgImage(card.image, {
						fetch: fetchImpl,
						cache: options.ogImages,
						retryDelayMs: options.ogRetryDelayMs,
					})
				: Promise.resolve(undefined),
			resolveFavicon(card.domain, {
				fetch: fetchImpl,
				candidates: card.favicon ? [card.favicon] : [],
				pageUrl: base,
				cache: options.favicons,
			}),
		]);
		return {
			...card,
			image,
			favicon,
		};
	} catch {
		return fallback;
	}
}
