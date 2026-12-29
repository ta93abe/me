import { withHttps } from "./embed-utils.ts";

export type ParsedSpotify = {
	path: string;
	url: string;
};

const SPOTIFY_HOST = /^(?:open\.)?spotify\.com$/;

const EMBED_PATH =
	/^(?:\/intl-[a-z]{2}(?:-[a-z]{2})?)?(\/(?:track|album|playlist|episode|show|artist|audiobook)\/[A-Za-z0-9]+)$/;

export function parseSpotifyUrl(raw: string): ParsedSpotify | null {
	let parsed: URL;
	try {
		parsed = new URL(raw.trim());
	} catch {
		return null;
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		return null;
	}
	const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
	if (!SPOTIFY_HOST.test(host)) {
		return null;
	}
	const match = EMBED_PATH.exec(parsed.pathname);
	if (!match?.[1]) {
		return null;
	}
	const path = `${match[1]}${parsed.search}`;
	return {
		path,
		url: parsed.href,
	};
}

export function spotifyEmbedSrc(raw: string): string | null {
	const parsed = parseSpotifyUrl(raw);
	if (!parsed) {
		return null;
	}
	return `https://open.spotify.com/embed${parsed.path}`;
}

const ANGLED_SPOTIFY = /^<(https?:\/\/[^>\s]+)>(?:[ \t]*\n+|$)/i;
const MD_SPOTIFY = /^\[[^\]]*\]\(([^)\s]+)\)(?:[ \t]*\n+|$)/;
const BARE_SPOTIFY =
	/^((?:https?:\/\/)?(?:open\.)?spotify\.com\/[^\s]+)(?:[ \t]*\n+|$)/i;

export function matchStandaloneSpotifyBlock(
	src: string,
): { raw: string; href: string } | null {
	const candidates: Array<{ raw: string; href: string }> = [];

	const angled = ANGLED_SPOTIFY.exec(src);
	if (angled?.[1]) {
		candidates.push({ raw: angled[0], href: angled[1] });
	}

	const mdLink = MD_SPOTIFY.exec(src);
	if (mdLink?.[1]) {
		candidates.push({ raw: mdLink[0], href: mdLink[1] });
	}

	const bare = BARE_SPOTIFY.exec(src);
	if (bare?.[1]) {
		candidates.push({ raw: bare[0], href: withHttps(bare[1]) });
	}

	for (const candidate of candidates) {
		if (parseSpotifyUrl(candidate.href)) {
			return candidate;
		}
	}

	return null;
}
