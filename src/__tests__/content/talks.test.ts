import { describe, expect, it } from "vitest";

import { isYoutubeId } from "@/lib/content/youtube-url";
import {
	TALK_THUMBNAIL_SIZES,
	talkThumbnailSrcset,
	talkThumbnailUrl,
	talkYoutubeUrl,
} from "@/lib/talks/talks";

import { readTalks } from "../helpers/site-content.ts";

// src/content/talks/*.mdx を schema で検証し、新しい順に読む。
const TALKS = readTalks();

describe("talks collection", () => {
	it("lists recorded appearances newest first", () => {
		expect(TALKS.map((talk) => talk.slug)).toEqual([
			"frosty-friday-live-challenge-vol56",
			"mintsuyo-2026-rookie",
		]);
		expect(TALKS.map((talk) => talk.date)).toEqual([
			"2026-08-27",
			"2026-05-14",
		]);
	});

	it("keeps unique kebab slugs and valid YouTube ids", () => {
		const slugs = TALKS.map((talk) => talk.slug);
		expect(new Set(slugs).size).toBe(slugs.length);

		for (const talk of TALKS) {
			if (talk.slideSlug) {
				expect(talk.slideSlug).toMatch(/^[a-z][a-z0-9-]*$/);
			}
			expect(talk.slug).toMatch(/^[a-z][a-z0-9-]*$/);
			expect(talk.title.length).toBeGreaterThan(0);
			expect(talk.event.length).toBeGreaterThan(0);
			expect(talk.excerpt.length).toBeGreaterThan(0);
			expect(talk.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
			expect(isYoutubeId(talk.youtubeId)).toBe(true);
			expect(talkYoutubeUrl(talk)).toBe(
				`https://www.youtube.com/watch?v=${talk.youtubeId}`,
			);
			expect(talkThumbnailUrl(talk)).toBe(
				`https://i.ytimg.com/vi/${talk.youtubeId}/hqdefault.jpg`,
			);
			expect(talkThumbnailSrcset(talk)).toBe(
				[
					`https://i.ytimg.com/vi/${talk.youtubeId}/mqdefault.jpg 320w`,
					`https://i.ytimg.com/vi/${talk.youtubeId}/hqdefault.jpg 480w`,
				].join(", "),
			);
			expect(talkThumbnailUrl(talk)).not.toContain("maxresdefault");
			expect(talkThumbnailSrcset(talk)).not.toContain("maxresdefault");
			for (const link of talk.links ?? []) {
				expect(link.href.startsWith("https://")).toBe(true);
				expect(link.label.length).toBeGreaterThan(0);
			}
		}
	});

	it("does not attach Frosty Friday to a demo deck", () => {
		const frosty = TALKS.find(
			(talk) => talk.slug === "frosty-friday-live-challenge-vol56",
		);
		expect(frosty?.slideSlug).toBeUndefined();
		const slideSlugs = TALKS.flatMap((talk) =>
			talk.slideSlug ? [talk.slideSlug] : [],
		);
		expect(slideSlugs).not.toContain("showcase");
		expect(slideSlugs).not.toContain("light");
	});

	it("points the two requested recordings at the live and playlist videos", () => {
		expect(TALKS.map((talk) => talk.youtubeId)).toEqual([
			"KLEApocYmww",
			"7yvAfZ8vCDU",
		]);
		expect(talkThumbnailUrl(TALKS[0]!)).toBe(
			"https://i.ytimg.com/vi/KLEApocYmww/hqdefault.jpg",
		);
		expect(talkThumbnailUrl(TALKS[1]!)).toBe(
			"https://i.ytimg.com/vi/7yvAfZ8vCDU/hqdefault.jpg",
		);
		expect(talkThumbnailSrcset(TALKS[1]!)).toContain("mqdefault.jpg 320w");
		expect(TALK_THUMBNAIL_SIZES).toContain("720px");
		expect(TALKS[0]?.youtubeThumbnailFit).toBe("standard");
		expect(TALKS[1]?.youtubeThumbnailFit).toBeUndefined();
		expect(
			TALKS.flatMap((talk) => (talk.links ?? []).map((link) => link.href)),
		).toEqual(
			expect.arrayContaining([
				"https://www.youtube.com/playlist?list=PLVj4iIZgzTAq2FzaBBgqFOtZaJTcoG3JR",
				"https://datatech-jp.connpass.com/event/386885/",
				"https://speakerdeck.com/ta93abe/cloudflare-dehazimeru-data-platform",
			]),
		);
	});
});
