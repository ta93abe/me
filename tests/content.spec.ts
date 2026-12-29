import { expect, test } from "@playwright/test";

const sampleCopy = /サンプルブック|テスト投稿|最初のブログ投稿/;
const hiddenSections = ["Gallery", "Atelier", "Bookshelf"] as const;

test.describe("Published content", () => {
	test("header only advertises live sections", async ({ page }) => {
		await page.goto("/blog");

		const nav = page.getByRole("navigation", { name: "メインナビゲーション" });
		await expect(nav.getByRole("link", { name: "About" })).toBeVisible();
		await expect(nav.getByRole("link", { name: "Blog" })).toBeVisible();
		await expect(nav.getByRole("link", { name: "Contact" })).toBeVisible();
		await expect(nav.getByRole("link", { name: "Links" })).toHaveCount(0);
		await expect(nav.getByRole("link", { name: "Tools" })).toHaveCount(0);
		await expect(nav.getByRole("link", { name: "Gadgets" })).toHaveCount(0);
		await expect(nav.getByRole("link", { name: "Slides" })).toHaveCount(0);

		for (const name of hiddenSections) {
			await expect(nav.getByRole("link", { name })).toHaveCount(0);
		}
	});

	test("blog lists the MDX posts from src/content/blog", async ({ page }) => {
		await page.goto("/blog");

		await expect(page.locator("h1").first()).toContainText("Blog");
		await expect(page.locator("#rss-feed-link")).toHaveAttribute(
			"href",
			"/rss.xml",
		);
		await expect(page.locator("#rss-feed-link")).toBeVisible();
		await expect(page.locator("body")).not.toContainText(sampleCopy);
		await expect(page.getByRole("link", { name: /dbt-jobs/ })).toHaveCount(0);
		await expect(
			page.locator("#blog-list").getByRole("link", { name: "Hello World" }),
		).toHaveAttribute("href", "/blog/hello-world/");
	});

	test("blog index lists titles without dates or excerpts", async ({
		page,
	}) => {
		await page.goto("/blog");

		await expect(page.locator("main time")).toHaveCount(0);
		await expect(page.locator("#blog-list").getByText("更新")).toHaveCount(0);
		await expect(page.locator("#blog-list article p")).toHaveCount(0);
	});

	test(
		"article tags link to the blog index filtered by that tag",
		{ tag: "@smoke" },
		async ({ page }) => {
			await page.goto("/blog/snowflake-world-tour-tokyo-2026/");

			const tags = page.getByRole("list", { name: "タグ" });
			await tags.getByRole("link", { name: "dbt" }).click();

			await expect(page).toHaveURL(/\/blog\/\?tag=dbt$/);
			await expect(
				page.locator('[data-filter-sort] .filter-chip[data-tag="dbt"]'),
			).toHaveAttribute("aria-pressed", "true");
			const list = page.locator("#blog-list");
			await expect(
				list.getByRole("link", { name: /Snowflake World Tour Tokyo/ }),
			).toBeVisible();
			await expect(
				list.getByRole("link", { name: "Hello World" }),
			).toBeHidden();

			await page
				.locator('[data-filter-sort] .filter-chip[data-tag="all"]')
				.click();
			await expect(page).toHaveURL(/\/blog\/$/);
			await expect(
				list.getByRole("link", { name: "Hello World" }),
			).toBeVisible();
		},
	);

	test("missing blog slug returns the 404 playground", async ({ page }) => {
		const response = await page.goto("/blog/does-not-exist");

		expect(response?.status()).toBe(404);
		await expect(page).toHaveTitle(/404/);
		await expect(page.locator("body")).not.toContainText(sampleCopy);

		const index = page.getByRole("navigation", { name: "主要ページ" });
		await expect(index.getByRole("link", { name: "About" })).toHaveAttribute(
			"href",
			"/about/",
		);
		await expect(index.getByRole("link", { name: "Blog" })).toHaveAttribute(
			"href",
			"/blog/",
		);
		await expect(index.getByRole("link", { name: "Contact" })).toHaveAttribute(
			"href",
			"/contact/",
		);
		await expect(page.getByRole("link", { name: "Gallery" })).toHaveCount(0);
	});

	test(
		"rss and blog sitemap stay valid without leftover Git posts",
		{ tag: "@smoke" },
		async ({ request }) => {
			const rss = await request.get("/rss.xml");
			expect(rss.ok()).toBeTruthy();
			expect(rss.headers()["content-type"]).toBe(
				"application/rss+xml; charset=utf-8",
			);
			expect(rss.headers()["content-signal"]).toBe(
				"ai-train=no, search=yes, ai-input=yes",
			);
			expect(rss.headers().link).toContain('</llms.txt>; rel="describedby"');
			const rssBody = await rss.text();
			expect(rssBody).toContain('<rss version="2.0"');
			expect(rssBody).toContain("<language>ja</language>");
			expect(rssBody).toContain("https://ta93abe.com/blog/hello-world/");
			expect(rssBody).toContain("ブログを始めようじゃないか。");
			expect(rssBody).toMatch(/<lastBuildDate>.+GMT<\/lastBuildDate>/);
			expect(rssBody).not.toContain("dbt-jobs");

			const sitemap = await request.get("/sitemap-blog.xml");
			expect(sitemap.ok()).toBeTruthy();
			const sitemapBody = await sitemap.text();
			expect(sitemapBody).toContain("<urlset");
			expect(sitemapBody).not.toContain("dbt-jobs");
			expect(sitemapBody).not.toMatch(/gallery|atelier|bookshelf/);
		},
	);

	test(
		"conventional sitemap URLs serve the sitemap index without redirect",
		{
			tag: "@smoke",
		},
		async ({ request }) => {
			for (const path of [
				"/sitemap.xml",
				"/sitemap_index.xml",
				"/sitemap-index.xml",
			]) {
				const response = await request.fetch(path, { maxRedirects: 0 });
				expect(response.status(), path).toBe(200);
				expect(response.headers()["content-type"], path).toMatch(/xml/);
				const body = await response.text();
				expect(body, path).toContain("<sitemapindex");
				expect(body, path).toContain("https://ta93abe.com/sitemap-0.xml");
				expect(body, path).toContain("https://ta93abe.com/sitemap-blog.xml");
			}
		},
	);

	test(
		"retired collection URLs redirect home",
		{ tag: "@smoke" },
		async ({ page }) => {
			for (const path of [
				"/gallery",
				"/gallery/dbt-jobs",
				"/atelier",
				"/bookshelf",
			]) {
				const response = await page.goto(path);
				expect(response?.status(), path).toBe(200);
				expect(new URL(page.url()).pathname, path).toBe("/");
				await expect(page.locator("body")).not.toContainText(sampleCopy);
			}
		},
	);
});
