import { test } from "@e2e-dev/web";
import { expect } from "e2e";

// Locator-only smoke test: no model, API key, or login required.
test.describe("Visitor contact journey", () => {
	test("a visitor can reach Contact through the home and About pages", async ({
		app,
		browser,
		screen,
	}) => {
		await app.open("/");
		await expect(screen.getByRole("heading", "Takumi Abe")).toBeVisible();

		await screen
			.getByRole("navigation", "主なページ")
			.getByRole("link", "About")
			.tap();
		await expect(browser).toHaveURL("/about/");
		await expect(screen.getByRole("heading", "About")).toBeVisible();

		await screen.getByRole("main").getByRole("link", "Contact").tap();
		await expect(browser).toHaveURL("/contact/");
		await expect(screen.getByRole("heading", "Contact")).toBeVisible();
	});
});
