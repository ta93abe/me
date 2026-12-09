import { expect, test } from "@playwright/test";

const hiddenSections = ["Gallery", "Atelier", "Bookshelf"] as const;

test.describe("Works", () => {
	test("lists the three featured works from one source", async ({ page }) => {
		const response = await page.goto("/works");
		expect(response?.status()).toBe(200);

		await expect(page).toHaveTitle(/Works/);
		await expect(
			page.getByRole("heading", { level: 1, name: "Works" }),
		).toBeVisible();

		await expect(page.getByRole("link", { name: /dbt-jobs/ })).toHaveAttribute(
			"href",
			"https://github.com/ta93abe/dbt-jobs",
		);
		await expect(page.getByRole("link", { name: /dbt-intro/ })).toHaveAttribute(
			"href",
			"https://github.com/ta93abe/dbt-intro",
		);
		await expect(page.getByRole("link", { name: /enbu/ })).toHaveAttribute(
			"href",
			"https://github.com/ta93abe/enbu",
		);

		for (const name of hiddenSections) {
			await expect(page.getByRole("link", { name })).toHaveCount(0);
		}
	});

	test(
		"lists featured works on home and stays reachable from the entrance",
		{
			tag: "@smoke",
		},
		async ({ page }) => {
			await page.goto("/");

			const archive = page.locator("#archive");
			await expect(
				archive.getByRole("heading", { name: "つくるもの" }),
			).toBeVisible();
			await expect(
				archive.getByRole("link", { name: /dbt-jobs/ }),
			).toHaveAttribute("href", "https://github.com/ta93abe/dbt-jobs");
			await expect(
				archive.getByRole("link", { name: "Works 一覧へ" }),
			).toHaveAttribute("href", "/works/");

			await page
				.locator("section#hero")
				.getByRole("navigation", { name: "主なページ" })
				.getByRole("link", { name: "Works" })
				.click();
			await expect(page).toHaveURL(/\/works\/?$/);
			await expect(page.getByRole("link", { name: /dbt-jobs/ })).toBeVisible();
		},
	);
});
