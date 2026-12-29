import { parseSpotifyUrl } from "./spotify-url.ts";
import { parseTweetUrl } from "./tweet-url.ts";
import { parseYoutubeUrl } from "./youtube-url.ts";

export type ParsedLinkUrl = {
	href: string;
};

const PRIVATE_HOST_NAME =
	/^(?:localhost|.*\.localhost|.*\.local|.*\.internal)$/;
const PRIVATE_IPV4 =
	/^(?:0|10|127)\.\d+\.\d+\.\d+$|^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$|^169\.254\.\d+\.\d+$|^172\.(?:1[6-9]|2\d|3[0-1])\.\d+\.\d+$|^192\.168\.\d+\.\d+$/;
const PRIVATE_IPV6 =
	/^(?:::|::1|0:0:0:0:0:0:0:0|0:0:0:0:0:0:0:1|::ffff:|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/;

export function isPublicHttpUrl(parsed: URL): boolean {
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		return false;
	}
	const rawHost = parsed.hostname.toLowerCase().replace(/\.+$/, "");
	if (!rawHost) {
		return false;
	}
	const host =
		rawHost.startsWith("[") && rawHost.endsWith("]")
			? rawHost.slice(1, -1)
			: rawHost;
	if (
		PRIVATE_HOST_NAME.test(host) ||
		PRIVATE_IPV4.test(host) ||
		PRIVATE_IPV6.test(host)
	) {
		return false;
	}
	return true;
}

export function parseLinkUrl(raw: string): ParsedLinkUrl | null {
	let parsed: URL;
	try {
		parsed = new URL(raw.trim());
	} catch {
		return null;
	}

	if (
		!isPublicHttpUrl(parsed) ||
		parseTweetUrl(parsed.href) ||
		parseYoutubeUrl(parsed.href) ||
		parseSpotifyUrl(parsed.href)
	) {
		return null;
	}

	return { href: parsed.href };
}

const ANGLED_LINK = /^<(https?:\/\/[^>\s]+)>(?:[ \t]*\n+|$)/i;
const MD_LINK = /^\[[^\]]*\]\(([^)\s]+)\)(?:[ \t]*\n+|$)/;
const BARE_LINK = /^(https?:\/\/[^\s<]+)(?:[ \t]*\n+|$)/i;

/**
 * 段落先頭の http(s) URL / Markdown リンクを 1 ブロックとして取る。
 * 文中の URL と X / YouTube URL は残す。
 */
export function matchStandaloneLinkBlock(
	src: string,
): { raw: string; href: string } | null {
	const candidates: Array<{ raw: string; href: string }> = [];

	const angled = ANGLED_LINK.exec(src);
	if (angled?.[1]) {
		candidates.push({ raw: angled[0], href: angled[1] });
	}

	const mdLink = MD_LINK.exec(src);
	if (mdLink?.[1]) {
		candidates.push({ raw: mdLink[0], href: mdLink[1] });
	}

	const bare = BARE_LINK.exec(src);
	if (bare?.[1]) {
		candidates.push({ raw: bare[0], href: bare[1] });
	}

	for (const candidate of candidates) {
		const parsed = parseLinkUrl(candidate.href);
		if (parsed) {
			return { raw: candidate.raw, href: parsed.href };
		}
	}

	return null;
}
