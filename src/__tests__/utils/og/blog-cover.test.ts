import { describe, expect, it } from "vitest";

import { blogCoverOgOptions } from "@/utils/og/blog-cover";
import { generateOgImage } from "@/utils/og/generate-og-image";

describe("blogCoverOgOptions (TA-2761)", () => {
	it("uses the slides cover layout with Blog and the publish date", () => {
		expect(
			blogCoverOgOptions({
				title: "Snowflake World Tour Tokyo 2026",
				publish_date: new Date("2026-09-12T00:00:00+09:00"),
			}),
		).toEqual({
			layout: "slides-cover",
			title: "Snowflake World Tour Tokyo 2026",
			subtitle: "2026年9月12日",
			event: "Blog",
			type: "blog",
		});
	});

	it("renders a PNG", async () => {
		const png = await generateOgImage(
			blogCoverOgOptions({
				title:
					"日本語のとても長いブログ記事のタイトルで折り返しを確かめるための文字列",
				publish_date: new Date("2026-12-26T00:00:00+09:00"),
			}),
		);
		expect(png.byteLength).toBeGreaterThan(1000);
		expect([png[0], png[1], png[2], png[3]]).toEqual([0x89, 0x50, 0x4e, 0x47]);
	}, 30_000);
});
