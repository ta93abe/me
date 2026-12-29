import { expect, test, type Page } from "@playwright/test";

const GSAP_CHUNK = /\/_astro\/gsap\.[^/]+\.js/;

async function expectStaticHero(page: Page) {
	for (const selector of [
		".home-hero-name",
		".home-hero-tagline",
		".home-hero-cta",
	]) {
		const group = page.locator(selector);
		await expect(group).toBeVisible();
		await expect(group).toHaveCSS("opacity", "1");
		await expect(group).toHaveCSS("transform", "none");
	}
}

test.describe("Hero entrance", () => {
	test("loads GSAP at home and clears temporary animation styles", async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: "no-preference" });
		const chunk = page.waitForResponse((response) =>
			GSAP_CHUNK.test(response.url()),
		);
		await page.goto("/");
		expect((await chunk).ok()).toBe(true);
		await expectStaticHero(page);
		await expect(page.locator(".home-hero-name")).not.toHaveAttribute(
			"style",
			/opacity|transform/,
		);
	});

	test(
		"does not load GSAP with reduced motion",
		{ tag: "@smoke" },
		async ({ page }) => {
			await page.emulateMedia({ reducedMotion: "reduce" });
			const chunks: string[] = [];
			page.on("request", (request) => {
				if (GSAP_CHUNK.test(request.url())) chunks.push(request.url());
			});
			await page.goto("/", { waitUntil: "networkidle" });
			await expectStaticHero(page);
			expect(chunks).toEqual([]);
		},
	);

	test("keeps the hero readable if the GSAP download fails", async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await page.route(GSAP_CHUNK, (route) => route.abort());
		const failure = page.waitForEvent("requestfailed", (request) =>
			GSAP_CHUNK.test(request.url()),
		);
		await page.goto("/");
		await failure;
		await expectStaticHero(page);
		await page.locator("#hero").getByRole("link", { name: "Works" }).click();
		await expect(page).toHaveURL(/\/works\/$/);
	});

	test("does not load the entrance on other pages", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "no-preference" });
		const chunks: string[] = [];
		page.on("request", (request) => {
			if (GSAP_CHUNK.test(request.url())) chunks.push(request.url());
		});
		await page.goto("/about/", { waitUntil: "networkidle" });
		expect(chunks).toEqual([]);
	});
});
