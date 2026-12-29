import type { APIRoute } from "astro";

import { getBlogList } from "@/lib/content/blog-collection";
import { blogCoverOgOptions, type BlogOgPost } from "@/utils/og/blog-cover";
import { generateOgImage } from "@/utils/og/generate-og-image";

export const prerender = true;

export async function getStaticPaths() {
	return (await getBlogList()).map((post) => ({
		params: { slug: post.slug },
		props: { title: post.title, publish_date: post.publish_date },
	}));
}

type Props = BlogOgPost;

// スライドと同じカバー風（TA-2761）。以前は汎用カード（subtitle: Blog）だった。
export const GET: APIRoute<Props> = async ({ props }) => {
	const png = await generateOgImage(blogCoverOgOptions(props));

	return new Response(Buffer.from(png), {
		headers: {
			"Content-Type": "image/png",
			"Cache-Control": "public, max-age=31536000, immutable",
		},
	});
};
