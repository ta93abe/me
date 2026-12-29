import { describe, expect, it } from "vitest";

import { hasLiveTweet } from "@/lib/content/tweet-live";

describe("hasLiveTweet edge cases", () => {
	it("ignores <Tweet live /> inside fenced and inline code blocks", () => {
		expect(hasLiveTweet('```mdx\n<Tweet id="123" live />\n```')).toBe(false);
		expect(hasLiveTweet('~~~mdx\n<Tweet id="123" live />\n~~~')).toBe(false);
		expect(hasLiveTweet('書き方は `<Tweet id="123" live />` です。')).toBe(
			false,
		);
	});

	it("ignores explicit live={false}", () => {
		expect(hasLiveTweet('<Tweet id="123" live={false} />')).toBe(false);
		expect(hasLiveTweet('<Tweet id="123" live="false" />')).toBe(false);
	});

	it("matches real <Tweet live /> outside code", () => {
		expect(
			hasLiveTweet('```mdx\n<Tweet id="1" />\n```\n\n<Tweet id="2" live />\n'),
		).toBe(true);
		expect(hasLiveTweet('<Tweet id="2" live={true} />')).toBe(true);
	});
});
