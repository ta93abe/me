import { describe, expect, it, vi } from "vitest";

import { blogEmbedHtml } from "@/lib/content/blog-embed-html";

describe("blogEmbedHtml", () => {
	it("renders spotify embeds without fetching", async () => {
		const fetchImpl = vi.fn();
		const html = await blogEmbedHtml(
			{
				kind: "spotify",
				href: "https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl",
			},
			{ fetch: fetchImpl },
		);
		expect(html).toContain(
			"https://open.spotify.com/embed/track/11dFghVXANMlKmJXsNCbNl",
		);
		expect(fetchImpl).not.toHaveBeenCalled();
	});

	it("falls back cleanly when tweet, youtube, and link fetches fail", async () => {
		const failingFetch = vi.fn(async () => new Response("no", { status: 500 }));
		const tweet = await blogEmbedHtml(
			{ kind: "tweet", id: "20", href: "https://x.com/jack/status/20" },
			{ fetch: failingFetch },
		);
		expect(tweet).toContain("tweet-embed-fallback");

		const youtube = await blogEmbedHtml(
			{
				kind: "youtube",
				id: "dQw4w9WgXcQ",
				href: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
			},
			{ fetch: failingFetch },
		);
		expect(youtube).toContain('data-youtube-id="dQw4w9WgXcQ"');

		const link = await blogEmbedHtml(
			{ kind: "link", href: "https://example.com/post" },
			{ fetch: failingFetch },
		);
		expect(link).toContain('class="embed-card embed-card-no-image"');
		expect(link).toContain("example.com");
	});
});
