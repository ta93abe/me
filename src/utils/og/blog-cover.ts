import { formatDate } from "../date";
import type { OgCardOptions } from "./card";

export interface BlogOgPost {
	title: string;
	publish_date: Date;
}

/**
 * ブログ記事の OG 画像の描き方（TA-2761）。スライドと同じカバー風（slides-cover）で、
 * 上のアクセント行に「Blog」、メタ行に公開日（日本語）とサイト名を出す。
 */
export function blogCoverOgOptions(post: BlogOgPost): OgCardOptions {
	return {
		layout: "slides-cover",
		title: post.title,
		subtitle: formatDate(post.publish_date),
		event: "Blog",
		type: "blog",
	};
}
