import { escapeHtml, safeHttpHref } from "./embed-utils.ts";
import { parseSpotifyUrl, spotifyEmbedSrc } from "./spotify-url.ts";

export function spotifyFallbackHtml(href: string): string {
	const safeHref = safeHttpHref(href);
	const display = (safeHref ?? href).replace(/^https:\/\//, "");
	const body = `<span class="embed-card-body"><span class="embed-card-title">Spotifyで聴く</span><span class="embed-card-site"><span class="embed-card-domain">${escapeHtml(display)}</span></span></span>`;
	if (!safeHref) {
		return `<figure class="embed-spotify embed-spotify-fallback"><span class="embed-card embed-spotify-link">${body}</span></figure>\n`;
	}
	return `<figure class="embed-spotify embed-spotify-fallback"><a class="embed-card embed-spotify-link" href="${escapeHtml(safeHref)}" rel="noopener noreferrer" target="_blank">${body}</a></figure>\n`;
}

export function spotifyEmbedHtml(href: string): string {
	const src = spotifyEmbedSrc(href);
	if (!src || !parseSpotifyUrl(href)) {
		return spotifyFallbackHtml(href);
	}
	return `<figure class="embed-spotify"><iframe class="embed-spotify-frame" src="${escapeHtml(src)}" title="Spotify embed" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"></iframe></figure>\n`;
}
