export const SITE = {
	name: "Takumi Abe",
	handle: "ta93abe",
	tagline: "データ基盤と CI を書くソフトウェアエンジニア。絵と音楽も置く。",
	description:
		"データ基盤と CI を書くソフトウェアエンジニア、Takumi Abe (ta93abe) のポートフォリオ。絵と音楽も置く。",
	author: "Takumi Abe",
	/** 著者の正規 URL。JSON-LD Person.url と記事 byline がこれを読む */
	authorPath: "/about/",
	url: "https://ta93abe.com",
	locale: "ja_JP",
	lang: "ja",
	/** X (Twitter) @handle — meta twitter:site / creator 用 */
	twitter: "@ta93abe_",
	/** Newsletter（Substack）。Links エントリと同じ公開 URL */
	substackUrl: "https://ta93abe.substack.com",
	/** 購読導線のリンク先。埋め込みウィジェットは使わない */
	substackSubscribeUrl: "https://ta93abe.substack.com/subscribe",
} as const;

export type SiteConfig = typeof SITE;

/** スライド本文の置換トークン。MDX は `{` を式として読むので `{{ }}` は使えない。 */
export const SLIDE_TWITTER_TOKEN = "%%site.twitter%%";

export function xProfileUrl(handle: string = SITE.twitter): string {
	const name = handle.startsWith("@") ? handle.slice(1) : handle;
	return `https://x.com/${name}`;
}

/**
 * トップの次の行動。リストではなく導線。Gallery は出さない。
 * 代表作の一覧は `/works`。
 */
export const HOME_CTAS = [
	{ href: "/works/", label: "Works" },
	{ href: "/about/", label: "About" },
	{ href: "/blog/", label: "Blog" },
	{ href: "/contact/", label: "Contact" },
] as const;
