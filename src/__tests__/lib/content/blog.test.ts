import { describe, expect, it } from "vitest";

import {
	blogNeighbors,
	blogTagHref,
	countBlogTags,
	sortBlogList,
	type BlogListItem,
} from "@/lib/content/blog";

function item(
	partial: Partial<BlogListItem> &
		Pick<BlogListItem, "slug" | "title" | "publish_date">,
): BlogListItem {
	return {
		excerpt: partial.excerpt ?? "",
		tags: partial.tags ?? [],
		...partial,
	};
}

describe("blog list helpers", () => {
	it("sorts newest first and builds neighbors", () => {
		const posts = sortBlogList([
			item({
				slug: "old",
				title: "Old",
				publish_date: new Date("2026-01-01"),
				tags: ["a"],
			}),
			item({
				slug: "new",
				title: "New",
				publish_date: new Date("2026-08-30"),
				tags: ["a"],
			}),
			item({
				slug: "mid",
				title: "Mid",
				publish_date: new Date("2026-03-01"),
				tags: ["b"],
			}),
		]);

		expect(posts.map((post) => post.slug)).toEqual(["new", "mid", "old"]);

		const aroundMid = blogNeighbors(posts, "mid");
		expect(aroundMid.prev?.id).toBe("old");
		expect(aroundMid.next?.id).toBe("new");
		expect(aroundMid.related.map((post) => post.slug)).toEqual([]);

		const aroundNew = blogNeighbors(posts, "new");
		expect(aroundNew.related.map((post) => post.slug)).toEqual(["old"]);
	});

	it("counts tags per post, most used first, then by name", () => {
		const date = new Date("2026-01-01");
		const counts = countBlogTags([
			item({
				slug: "a",
				title: "A",
				publish_date: date,
				tags: ["dbt", "Snowflake"],
			}),
			item({
				slug: "b",
				title: "B",
				publish_date: date,
				tags: ["Snowflake", "Snowflake"],
			}),
			item({ slug: "c", title: "C", publish_date: date, tags: ["AI"] }),
		]);
		expect(counts).toEqual([
			{ tag: "Snowflake", count: 2 },
			{ tag: "AI", count: 1 },
			{ tag: "dbt", count: 1 },
		]);
	});

	it("builds an encoded /blog/?tag= link", () => {
		expect(blogTagHref("Snowflake")).toBe("/blog/?tag=Snowflake");
		expect(blogTagHref("イベントレポート")).toBe(
			`/blog/?tag=${encodeURIComponent("イベントレポート")}`,
		);
		expect(blogTagHref("a&b c")).toBe("/blog/?tag=a%26b+c");
	});
});
