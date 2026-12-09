import { describe, expect, it } from "vitest";

import { SITE } from "@/config/site";
import { profileUrls } from "@/lib/content/site-data";
import { toDatetimeAttr } from "@/utils/date";
import {
	generateArticleItemListSchema,
	generateBlogCollectionSchema,
	generateBlogPostingSchema,
	generateBreadcrumbSchema,
	generateContactPageSchema,
	generateGadgetDetailSchema,
	generateGadgetItemPageSchema,
	generateGadgetProductSchema,
	generateGadgetsItemListSchema,
	generateLinksCollectionSchema,
	generatePersonSchema,
	generateProfilePageSchema,
	generateSlideDeckSchema,
	generateSlidesCollectionSchema,
	generateTalksCollectionSchema,
	generateToolsCollectionSchema,
	generateWebSiteSchema,
	generateWorksCollectionSchema,
	stringifySchema,
	talksCollectionDescription,
	worksCollectionDescription,
	contactPageDescription,
} from "@/utils/schema";

import { readLinks, readTalks, readWorks } from "../helpers/site-content.ts";

const LINKS = readLinks();
const WORKS = readWorks();
const TALKS = readTalks();
const SAME_AS = profileUrls(LINKS);

function postingGraph(...args: Parameters<typeof generateBlogPostingSchema>) {
	const schema = generateBlogPostingSchema(...args);
	const [person, posting] = schema["@graph"];
	return { schema, person, posting };
}

describe("generateWebSiteSchema", () => {
	const siteUrl = "https://example.com";

	it("should generate valid WebSite schema", () => {
		const schema = generateWebSiteSchema(siteUrl);

		expect(schema["@context"]).toBe("https://schema.org");
		expect(schema["@type"]).toBe("WebSite");
		expect(schema.url).toBe("https://example.com/");
	});

	it("should include author information", () => {
		const schema = generateWebSiteSchema(siteUrl);
		const person = generatePersonSchema(siteUrl, SAME_AS);

		expect(schema.author).toEqual({
			"@id": "https://example.com/about/#person",
		});
		expect(person["@id"]).toBe(schema.author["@id"]);
		expect(person["@type"]).toBe("Person");
		expect(person.name).toBe("Takumi Abe");
		expect(person.url).toBe(`${siteUrl}/about/`);
		expect(person.jobTitle).toBe("Software Engineer");
		expect(person.sameAs).toEqual(
			expect.arrayContaining([
				"https://github.com/ta93abe",
				"https://x.com/ta93abe",
				"https://linkedin.com/in/ta93abe",
			]),
		);
	});

	it("should exclude search action by default", () => {
		const schema = generateWebSiteSchema(siteUrl);

		expect(schema.potentialAction).toBeUndefined();
	});

	it("should include search action when enabled", () => {
		const schema = generateWebSiteSchema(siteUrl, {
			includeSearchAction: true,
		});

		expect(schema.potentialAction).toBeDefined();
		expect(schema.potentialAction?.["@type"]).toBe("SearchAction");
	});
});

describe("generatePersonSchema", () => {
	it("includes Person fields and sameAs profiles", () => {
		const schema = generatePersonSchema("https://example.com/", SAME_AS);

		expect(schema["@type"]).toBe("Person");
		expect(schema["@id"]).toBe("https://example.com/about/#person");
		expect(schema.name).toBe("Takumi Abe");
		expect(schema.url).toBe("https://example.com/about/");
		expect(schema.jobTitle).toBe("Software Engineer");
		expect(schema.description).toContain(
			"データ基盤と CI を書くソフトウェアエンジニア",
		);
		expect(schema.sameAs).toEqual(
			expect.arrayContaining([
				"https://github.com/ta93abe",
				"https://x.com/ta93abe",
				"https://linkedin.com/in/ta93abe",
			]),
		);
	});
});

describe("generateSlidesCollectionSchema", () => {
	it("lists decks as PresentationDigitalDocument parts", () => {
		const schema = generateSlidesCollectionSchema("https://example.com/", [
			{
				slug: "showcase",
				title: "デザインシステム ショーケース",
				description: "全スライド型の見本。",
				date: "2026-09-06",
			},
		]);

		expect(schema["@type"]).toBe("CollectionPage");
		expect(schema.url).toBe("https://example.com/slides/");
		expect(schema.hasPart).toEqual([
			{
				"@type": "PresentationDigitalDocument",
				name: "デザインシステム ショーケース",
				description: "全スライド型の見本。",
				url: "https://example.com/slides/showcase/",
				datePublished: "2026-09-06",
			},
		]);
		expect(schema.description).toContain("デザインシステム ショーケース");
	});
});

describe("generateSlideDeckSchema", () => {
	it("points image and PDF encoding at the same-origin deck", () => {
		const schema = generateSlideDeckSchema(
			"https://example.com/",
			{
				slug: "showcase",
				title: "デザインシステム ショーケース",
				description: "全スライド型の見本。",
				date: "2026-09-06",
			},
			SAME_AS,
		);

		expect(schema["@type"]).toBe("PresentationDigitalDocument");
		expect(schema.url).toBe("https://example.com/slides/showcase/");
		expect(schema.image).toBe("https://example.com/og/slides/showcase.png");
		expect(schema.author.name).toBe("Takumi Abe");
		expect(schema.isPartOf.url).toBe("https://example.com/slides/");
		expect(schema.encoding).toEqual({
			"@type": "MediaObject",
			encodingFormat: "application/pdf",
			contentUrl: "https://example.com/slides/showcase.pdf",
		});
	});
});

describe("generateProfilePageSchema", () => {
	it("wraps Person as the About main entity", () => {
		const schema = generateProfilePageSchema("https://example.com/", SAME_AS);
		expect(schema["@type"]).toBe("ProfilePage");
		expect(schema.url).toBe("https://example.com/about/");
		expect(schema.mainEntity["@type"]).toBe("Person");
		expect(schema.mainEntity["@id"]).toBe("https://example.com/about/#person");
		expect(schema.mainEntity.url).toBe("https://example.com/about/");
	});
});

describe("generateContactPageSchema", () => {
	it("points Contact at the same Person", () => {
		const schema = generateContactPageSchema(
			"https://example.com/",
			SAME_AS,
			contactPageDescription(LINKS),
		);
		expect(schema["@type"]).toBe("ContactPage");
		expect(schema.url).toBe("https://example.com/contact/");
		expect(schema.mainEntity["@id"]).toBe("https://example.com/about/#person");
		expect(schema.mainEntity.name).toBe("Takumi Abe");
		expect(schema.description.length).toBeGreaterThanOrEqual(50);
		expect(schema.description).toMatch(/X（@ta93abe）/);
		expect(schema.description).not.toContain("@ta93abe_");
	});
});

describe("generateWorksCollectionSchema", () => {
	it("lists featured GitHub works as SoftwareSourceCode", () => {
		const schema = generateWorksCollectionSchema(
			"https://example.com/",
			WORKS,
			worksCollectionDescription(WORKS),
		);
		expect(schema["@type"]).toBe("CollectionPage");
		expect(schema.url).toBe("https://example.com/works/");
		expect(schema.hasPart.map((part) => part.name)).toEqual([
			"dbt-jobs",
			"dbt-intro",
			"enbu",
		]);
		expect(schema.hasPart[0]?.codeRepository).toContain("github.com");
		expect(schema.description.length).toBeGreaterThanOrEqual(50);
		expect(schema.description).toContain("dbt-jobs");
		expect(schema.description).toContain("DuckDB");
	});
});

describe("generateTalksCollectionSchema", () => {
	it("lists appearances as Event parts with YouTube recordings", () => {
		const schema = generateTalksCollectionSchema(
			"https://example.com/",
			TALKS,
			SAME_AS,
			talksCollectionDescription(TALKS),
		);
		expect(schema["@type"]).toBe("CollectionPage");
		expect(schema.url).toBe("https://example.com/talks/");
		expect(schema.hasPart.map((part) => part.name)).toEqual([
			"Frosty Friday Live Challenge Vol.56",
			"Cloudflare で始める Data Platform",
		]);
		expect(schema.hasPart[0]).toMatchObject({
			"@type": "Event",
			startDate: "2026-08-27",
			url: "https://www.youtube.com/watch?v=KLEApocYmww",
			eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
			superEvent: { "@type": "Event", name: "SnowVillage" },
			recordedIn: {
				"@type": "VideoObject",
				contentUrl: "https://www.youtube.com/watch?v=KLEApocYmww",
				thumbnailUrl: "https://i.ytimg.com/vi/KLEApocYmww/hqdefault.jpg",
			},
		});
		expect(schema.hasPart[1]?.performer.name).toBe("Takumi Abe");
		expect(schema.hasPart[1]?.recordedIn.contentUrl).toBe(
			"https://www.youtube.com/watch?v=7yvAfZ8vCDU",
		);
		expect(schema.hasPart[1]?.recordedIn.thumbnailUrl).toBe(
			"https://i.ytimg.com/vi/7yvAfZ8vCDU/hqdefault.jpg",
		);
		expect(schema.description.length).toBeGreaterThanOrEqual(50);
		expect(schema.description).toContain("Frosty Friday");
		expect(schema.description).toContain("Cloudflare");
	});
});

describe("generateLinksCollectionSchema", () => {
	it("lists curated profile URLs", () => {
		const schema = generateLinksCollectionSchema("https://example.com/", LINKS);
		expect(schema.hasPart.map((part) => part.name)).toEqual(
			expect.arrayContaining(["GitHub", "Zenn", "X"]),
		);
	});
});

describe("generateToolsCollectionSchema", () => {
	it("lists tools as SoftwareApplication", () => {
		const schema = generateToolsCollectionSchema("https://example.com/", [
			{
				name: "Nix",
				description: "再現可能な開発環境",
				url: "https://nixos.org/",
			},
		]);
		expect(schema.hasPart).toEqual([
			{
				"@type": "SoftwareApplication",
				name: "Nix",
				description: "再現可能な開発環境",
				url: "https://nixos.org/",
			},
		]);
	});
});

describe("generateBlogCollectionSchema", () => {
	it("lists posts with trailing-slash URLs", () => {
		const schema = generateBlogCollectionSchema("https://example.com/", [
			{
				slug: "hello-world",
				title: "Hello",
				excerpt: "note",
				date: new Date("2026-08-30T00:00:00.000Z"),
			},
		]);
		expect(schema.url).toBe("https://example.com/blog/");
		expect(schema.hasPart[0]).toMatchObject({
			"@type": "BlogPosting",
			headline: "Hello",
			url: "https://example.com/blog/hello-world/",
			datePublished: "2026-08-30T00:00:00.000Z",
		});
	});
});

describe("generateBlogPostingSchema", () => {
	const PERSON_ID = "https://example.com/about/#person";

	it("uses Person author and Blog collection", () => {
		const { schema, person, posting } = postingGraph(
			"https://example.com/",
			{
				slug: "hello-world",
				title: "Hello",
				excerpt: "note",
				date: new Date("2026-08-30T00:00:00.000Z"),
				image: "https://example.com/og/blog/hello-world.png",
				tags: ["ci"],
			},
			SAME_AS,
		);
		expect(schema["@context"]).toBe("https://schema.org");
		expect(posting["@type"]).toBe("BlogPosting");
		expect(posting.url).toBe("https://example.com/blog/hello-world/");
		expect(person["@id"]).toBe(PERSON_ID);
		expect(person.url).toBe("https://example.com/about/");
		expect(posting.author).toEqual({ "@id": PERSON_ID });
		expect(posting.publisher).toEqual({ "@id": PERSON_ID });
		expect(posting.isPartOf.url).toBe("https://example.com/blog/");
		expect(posting.keywords).toBe("ci");
	});

	it("defines Person once in @graph instead of inlining it twice", () => {
		const { schema, person, posting } = postingGraph(
			"https://example.com/",
			{
				slug: "hello-world",
				title: "Hello",
				excerpt: "note",
				date: new Date("2026-08-30T00:00:00.000Z"),
				image: "https://example.com/og/blog/hello-world.png",
			},
			SAME_AS,
		);
		const encoded = stringifySchema(schema);
		expect(encoded.match(/"@type":"Person"/g)).toHaveLength(1);
		expect(encoded.match(/"sameAs":/g)).toHaveLength(1);
		expect(person.sameAs).toEqual(
			expect.arrayContaining([
				"https://github.com/ta93abe",
				"https://x.com/ta93abe_",
			]),
		);
		expect(posting).not.toHaveProperty("sameAs");
		expect(posting.author).not.toHaveProperty("name");
		expect(posting.publisher).not.toHaveProperty("name");
	});

	it("adds wordCount and articleBody from the markdown body", () => {
		const { posting } = postingGraph(
			"https://example.com/",
			{
				slug: "hello-world",
				title: "Hello World",
				excerpt: "最初の Pubme 投稿",
				date: new Date("2026-08-30T00:00:00.000Z"),
				image: "https://example.com/og/blog/hello-world.png",
				body: "ブログを始めようじゃないか。",
			},
			SAME_AS,
		);
		expect(posting.wordCount).toBeGreaterThan(0);
		expect(Number.isInteger(posting.wordCount)).toBe(true);
		expect(posting.articleBody).toContain("ブログを始めようじゃないか");
		expect(posting.articleBody).not.toContain("Hello World");
	});

	it("sets dateModified to updatedDate only when the post was revised", () => {
		const date = new Date("2026-08-30T00:00:00.000Z");
		const updatedDate = new Date("2026-09-16T00:00:00.000Z");
		const { person, posting } = postingGraph(
			"https://example.com/",
			{
				slug: "hello-world",
				title: "Hello",
				excerpt: "note",
				date,
				updatedDate,
				image: "https://example.com/og/blog/hello-world.png",
			},
			SAME_AS,
		);

		expect(posting.datePublished).toBe(toDatetimeAttr(date));
		expect(posting.dateModified).toBe(toDatetimeAttr(updatedDate));
		expect(posting.dateModified).not.toBe(posting.datePublished);
		expect(person.name).toBe(SITE.author);
		expect(person.url).toBe(`https://example.com${SITE.authorPath}`);
	});

	it("falls dateModified back to datePublished when unrevised", () => {
		const { posting } = postingGraph(
			"https://example.com/",
			{
				slug: "hello-world",
				title: "Hello",
				excerpt: "note",
				date: new Date("2026-08-30T00:00:00.000Z"),
				image: "https://example.com/og/blog/hello-world.png",
			},
			SAME_AS,
		);
		expect(posting.dateModified).toBe(posting.datePublished);
	});

	it("keeps section copy and tags for a wrap-up post", () => {
		const body = `9/12, 9/13 と 2 日間にわたって毎年恒例の Snowflake World Tour Tokyo が開催されました。

## Semantic Viewは“作るもの”から“育てるもの”へ

Semantic view は何となく作ってはみたもののになりがち。
`;
		const { posting } = postingGraph(
			"https://example.com/",
			{
				slug: "snowflake-world-tour-tokyo-2026",
				title: "Snowflake World Tour Tokyo に行ってきたよー",
				excerpt: "いち参加者のラップアップ",
				date: new Date("2026-09-16T00:00:00.000Z"),
				image: "https://example.com/og/blog/snowflake.png",
				tags: ["Snowflake"],
				body,
			},
			SAME_AS,
		);
		expect(posting.wordCount).toBeGreaterThan(0);
		expect(posting.articleBody).toContain("9/12");
		expect(posting.articleBody).toContain("Semantic View");
		expect(posting.keywords).toBe("Snowflake");
		expect(generateArticleItemListSchema(body)).toBeUndefined();
	});
});

describe("generateArticleItemListSchema", () => {
	it("emits ItemList names for a paid-service bullet list", () => {
		const schema = generateArticleItemListSchema(`導入

- Claude Pro ($20)
- ChatGPT Plus (¥3,000)
- Cursor Pro+ ($60)
- Devin Pro ($20)
- OpenCode Go ($10)
- Google AI Pro (¥29,000 per year)
`);
		expect(schema?.["@type"]).toBe("ItemList");
		expect(schema?.itemListElement.map((item) => item.name)).toEqual([
			"Claude Pro",
			"ChatGPT Plus",
			"Cursor Pro+",
			"Devin Pro",
			"OpenCode Go",
			"Google AI Pro",
		]);
		expect(schema?.itemListElement[0]).toMatchObject({
			"@type": "ListItem",
			position: 1,
		});
	});

	it("returns undefined when the body has no product list", () => {
		expect(
			generateArticleItemListSchema("ブログを始めようじゃないか。"),
		).toBeUndefined();
	});
});

describe("generateBreadcrumbSchema", () => {
	it("starts at Home and trailing-slashes the rest", () => {
		const schema = generateBreadcrumbSchema("https://example.com/", [
			{ name: "Blog", path: "/blog" },
			{ name: "Hello", path: "/blog/hello-world" },
		]);
		expect(schema.itemListElement.map((item) => item.item)).toEqual([
			"https://example.com/",
			"https://example.com/blog/",
			"https://example.com/blog/hello-world/",
		]);
	});

	it("builds Home › Slides › title for a deck page", () => {
		const schema = generateBreadcrumbSchema("https://example.com/", [
			{ name: "Slides", path: "/slides/" },
			{ name: "Snowflake と dbt", path: "/slides/snowflake-dbt/" },
		]);
		expect(schema["@type"]).toBe("BreadcrumbList");
		expect(schema.itemListElement).toEqual([
			{
				"@type": "ListItem",
				position: 1,
				name: "Home",
				item: "https://example.com/",
			},
			{
				"@type": "ListItem",
				position: 2,
				name: "Slides",
				item: "https://example.com/slides/",
			},
			{
				"@type": "ListItem",
				position: 3,
				name: "Snowflake と dbt",
				item: "https://example.com/slides/snowflake-dbt/",
			},
		]);
	});
});

describe("generateGadgetItemPageSchema", () => {
	it("describes an unreviewed gadget as ItemPage about a Thing", () => {
		const schema = generateGadgetItemPageSchema("https://example.com/", {
			slug: "oura-ring-5",
			name: "Oura Ring 5",
			description: "睡眠と回復を見る。朝いちばんに数字を見る。",
			image: "https://example.com/media/gadgets/oura-ring-5.webp",
			brand: "Oura",
		});

		expect(schema).toEqual({
			"@context": "https://schema.org",
			"@type": "ItemPage",
			name: "Oura Ring 5",
			description: "睡眠と回復を見る。朝いちばんに数字を見る。",
			url: "https://example.com/gadgets/oura-ring-5/",
			inLanguage: "ja",
			about: {
				"@type": "Thing",
				name: "Oura Ring 5",
				image: "https://example.com/media/gadgets/oura-ring-5.webp",
				url: "https://example.com/gadgets/oura-ring-5/",
			},
			isPartOf: {
				"@type": "WebSite",
				name: SITE.name,
				url: "https://example.com",
			},
		});
		expect(schema).not.toHaveProperty("review");
		expect(schema).not.toHaveProperty("offers");
		expect(schema).not.toHaveProperty("aggregateRating");
	});
});

describe("generateGadgetProductSchema", () => {
	it("nests a Person review with rating and pro/con lists", () => {
		const schema = generateGadgetProductSchema("https://example.com/", {
			slug: "oura-ring-5",
			name: "Oura Ring 5",
			description: "睡眠と回復を見る。朝いちばんに数字を見る。",
			image: "https://example.com/media/gadgets/oura-ring-5.webp",
			brand: "Oura",
			rating: 4,
			pros: ["朝いちばんに数字が見える", "装着感が軽い"],
			cons: ["充電のタイミングを忘れやすい"],
		});

		expect(schema["@type"]).toBe("Product");
		expect(schema.url).toBe("https://example.com/gadgets/oura-ring-5/");
		expect(schema.brand).toEqual({ "@type": "Brand", name: "Oura" });
		expect(schema.review).toEqual({
			"@type": "Review",
			author: {
				"@type": "Person",
				name: "Takumi Abe",
				url: "https://example.com/about/",
			},
			reviewRating: {
				"@type": "Rating",
				ratingValue: 4,
				bestRating: 5,
				worstRating: 1,
			},
			positiveNotes: {
				"@type": "ItemList",
				itemListElement: [
					{
						"@type": "ListItem",
						position: 1,
						name: "朝いちばんに数字が見える",
					},
					{
						"@type": "ListItem",
						position: 2,
						name: "装着感が軽い",
					},
				],
			},
			negativeNotes: {
				"@type": "ItemList",
				itemListElement: [
					{
						"@type": "ListItem",
						position: 1,
						name: "充電のタイミングを忘れやすい",
					},
				],
			},
		});
		expect(schema).not.toHaveProperty("offers");
		expect(schema).not.toHaveProperty("aggregateRating");
	});

	it("omits empty pro/con ItemLists", () => {
		const schema = generateGadgetProductSchema("https://example.com/", {
			slug: "hhkb-type-s",
			name: "HHKB Type-S",
			description: "いちばん長く触っているもの。",
			image: "https://example.com/media/gadgets/hhkb-type-s.webp",
			brand: "HHKB",
			rating: 5,
			pros: [],
		});

		expect(schema.review.reviewRating.ratingValue).toBe(5);
		expect(schema.review.positiveNotes).toBeUndefined();
		expect(schema.review.negativeNotes).toBeUndefined();
	});
});

describe("generateGadgetDetailSchema", () => {
	const base = {
		slug: "oura-ring-5",
		name: "Oura Ring 5",
		description: "睡眠と回復を見る。朝いちばんに数字を見る。",
		image: "https://example.com/media/gadgets/oura-ring-5.webp",
		brand: "Oura",
	};

	it("uses ItemPage when rating is absent", () => {
		const schema = generateGadgetDetailSchema("https://example.com/", base);
		expect(schema["@type"]).toBe("ItemPage");
	});

	it("uses Product with a nested Review when rating is present", () => {
		const schema = generateGadgetDetailSchema("https://example.com/", {
			...base,
			rating: 3,
			pros: ["数字が見える"],
			cons: ["充電が要る"],
		});
		expect(schema["@type"]).toBe("Product");
		if (schema["@type"] !== "Product") {
			throw new Error("expected Product schema");
		}
		expect(schema.review.author.name).toBe("Takumi Abe");
		expect(schema.review.reviewRating.ratingValue).toBe(3);
		expect(schema.review.positiveNotes?.itemListElement[0]?.name).toBe(
			"数字が見える",
		);
		expect(schema.review.negativeNotes?.itemListElement[0]?.name).toBe(
			"充電が要る",
		);
	});
});

describe("generateGadgetsItemListSchema", () => {
	it("lists gadget URLs with trailing slashes", () => {
		const schema = generateGadgetsItemListSchema(
			"https://example.com/",
			[
				{ slug: "oura-ring-5", name: "Oura Ring 5" },
				{ slug: "hhkb-type-s", name: "HHKB Type-S" },
			],
			"毎日触っている物。",
		);

		expect(schema["@type"]).toBe("ItemList");
		expect(schema.url).toBe("https://example.com/gadgets/");
		expect(schema.itemListElement).toEqual([
			{
				"@type": "ListItem",
				position: 1,
				name: "Oura Ring 5",
				url: "https://example.com/gadgets/oura-ring-5/",
			},
			{
				"@type": "ListItem",
				position: 2,
				name: "HHKB Type-S",
				url: "https://example.com/gadgets/hhkb-type-s/",
			},
		]);
	});
});

describe("stringifySchema", () => {
	it("should stringify JSON correctly", () => {
		const schema = { "@type": "Test", name: "Example" };
		const result = stringifySchema(schema);

		expect(result).toBe('{"@type":"Test","name":"Example"}');
	});

	it("should escape < characters for XSS prevention", () => {
		const schema = { content: "<script>alert('xss')</script>" };
		const result = stringifySchema(schema);

		expect(result).not.toContain("<");
		expect(result).toContain("\\u003c");
	});
});

describe("generateWorksCollectionSchema relative hrefs", () => {
	it("resolves site-internal work paths against siteUrl", () => {
		const schema = generateWorksCollectionSchema(
			"https://example.com/",
			[{ title: "Note", href: "/blog/note/", excerpt: "internal work" }],
			"desc",
		);
		expect(schema.hasPart[0]?.url).toBe("https://example.com/blog/note/");
		expect(schema.hasPart[0]?.codeRepository).toBe(
			"https://example.com/blog/note/",
		);
	});
});
