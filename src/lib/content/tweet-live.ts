/**
 * `<Tweet live />`（ブログだけ）で読む X の公式ウィジェット。
 * 既定は静的カードで、live のときだけ閲覧時に widgets.js を読み、iframe の埋め込みに差し替える。
 */
export const TWEET_WIDGETS_ORIGIN = "https://platform.twitter.com";
export const TWEET_WIDGETS_SRC = `${TWEET_WIDGETS_ORIGIN}/widgets.js`;

const CODE_FENCE = /^[ \t]*(?:```+|~~~+)[\s\S]*?^[ \t]*(?:```+|~~~+)[ \t]*$/gm;
const INLINE_CODE = /`[^`\n]+`/g;
const LIVE_TWEET_TAG =
	/<Tweet\b[^>]*\slive(?:\s*=\s*(?:\{\s*true\s*\}|"true"|'true')|(?=\s|\/?>))/;

/** 記事の MDX に `<Tweet ... live />` があるか（そのページだけ CSP に widgets.js を足す）。 */
export function hasLiveTweet(mdx: string): boolean {
	const withoutCode = mdx
		.replace(/\r\n/g, "\n")
		.replace(CODE_FENCE, "")
		.replace(INLINE_CODE, "");
	return LIVE_TWEET_TAG.test(withoutCode);
}
