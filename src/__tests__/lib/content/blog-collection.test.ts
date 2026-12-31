import { beforeEach, describe, expect, it, vi } from "vitest";

import {
	getBlogEntries,
	getBlogList,
	type BlogEntry,
} from "@/lib/content/blog-collection";

const { getCollection } = vi.hoisted(() => ({ getCollection: vi.fn() }));
vi.mock("astro:content", () => ({ getCollection }));

function post(id: string, date: string, published: boolean): BlogEntry {
	return {
		id,
		collection: "blog",
		body: id,
		data: {
			title: id,
			excerpt: id,
			date: new Date(date),
			tags: [],
			published,
		},
	};
}

describe("published blog collection", () => {
	beforeEach(() => {
		const entries = [
			post("older-post", "2026-01-01", true),
			post("unpublished-post", "2026-03-01", false),
			post("newer-post", "2026-02-01", true),
		];
		getCollection.mockImplementation(
			(_name: string, filter?: (entry: BlogEntry) => boolean) =>
				Promise.resolve(filter ? entries.filter(filter) : entries),
		);
	});

	it("excludes drafts from the entries and list used by public surfaces", async () => {
		const expected = ["newer-post", "older-post"];
		expect((await getBlogEntries()).map(({ id }) => id)).toEqual(expected);
		expect((await getBlogList()).map(({ slug }) => slug)).toEqual(expected);
	});
});
