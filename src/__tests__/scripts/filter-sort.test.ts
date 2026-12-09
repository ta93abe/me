/// <reference lib="dom" />
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { enhanceFilterSort } from "@/scripts/filter-sort";

const filterSortSource = readFileSync(
	join(
		dirname(fileURLToPath(import.meta.url)),
		"../../components/FilterSort.astro",
	),
	"utf8",
);

function mountFilterSort(): {
	root: HTMLElement;
	allChip: HTMLButtonElement;
	astroChip: HTMLButtonElement;
	rustChip: HTMLButtonElement;
	resetBtn: HTMLButtonElement;
	status: HTMLElement;
	items: HTMLElement[];
} {
	document.body.innerHTML = `
		<div data-filter-sort data-container="blog-list">
			<div>
				<button type="button" class="filter-chip active" data-tag="all" aria-pressed="true">すべて</button>
				<button type="button" class="filter-chip" data-tag="astro" aria-pressed="false">astro</button>
				<button type="button" class="filter-chip" data-tag="rust" aria-pressed="false">rust</button>
			</div>
			<div class="active-filter-area hidden">
				<span class="active-filter-tag"></span>
				<button type="button" class="reset-filter-btn">リセット</button>
			</div>
			<p class="filter-status sr-only" role="status" aria-live="polite"></p>
			<div class="empty-state hidden">
				<button type="button" class="reset-all-btn">フィルターをリセット</button>
			</div>
		</div>
		<div id="blog-list">
			<article data-item data-tags="astro,web">Post 1</article>
			<article data-item data-tags="rust">Post 2</article>
			<article data-item data-tags="astro">Post 3</article>
		</div>
	`;

	const root = document.querySelector<HTMLElement>("[data-filter-sort]");
	const allChip = document.querySelector<HTMLButtonElement>('[data-tag="all"]');
	const astroChip =
		document.querySelector<HTMLButtonElement>('[data-tag="astro"]');
	const rustChip =
		document.querySelector<HTMLButtonElement>('[data-tag="rust"]');
	const resetBtn =
		document.querySelector<HTMLButtonElement>(".reset-filter-btn");
	const status = document.querySelector<HTMLElement>(".filter-status");
	const items = Array.from(
		document.querySelectorAll<HTMLElement>("#blog-list [data-item]"),
	);

	if (
		!root ||
		!allChip ||
		!astroChip ||
		!rustChip ||
		!resetBtn ||
		!status ||
		items.length !== 3
	) {
		throw new Error("filter-sort fixture is incomplete");
	}

	return { root, allChip, astroChip, rustChip, resetBtn, status, items };
}

describe("FilterSort", () => {
	afterEach(() => {
		document.body.innerHTML = "";
	});

	it("scopes [data-item].filter-hidden globally so external list items actually hide", () => {
		expect(filterSortSource).toMatch(/:global\(\[data-item\]\.filter-hidden\)/);
		expect(filterSortSource).not.toMatch(/^\s*\[data-item\]\.filter-hidden/m);
	});

	it("hides non-matching items, syncs aria-pressed, and announces status", () => {
		const { allChip, astroChip, rustChip, resetBtn, status, items } =
			mountFilterSort();
		enhanceFilterSort();

		expect(status.textContent).toBe("");
		expect(items.every((item) => !item.hidden)).toBe(true);

		astroChip.click();

		expect(allChip.getAttribute("aria-pressed")).toBe("false");
		expect(astroChip.getAttribute("aria-pressed")).toBe("true");
		expect(rustChip.getAttribute("aria-pressed")).toBe("false");
		expect(items[0]?.hidden).toBe(false);
		expect(items[1]?.hidden).toBe(true);
		expect(items[1]?.classList.contains("filter-hidden")).toBe(true);
		expect(items[2]?.hidden).toBe(false);
		expect(status.textContent).toBe("タグ「astro」で2件を表示中");

		resetBtn.click();

		expect(allChip.getAttribute("aria-pressed")).toBe("true");
		expect(astroChip.getAttribute("aria-pressed")).toBe("false");
		expect(items.every((item) => !item.hidden)).toBe(true);
		expect(status.textContent).toBe("すべて（3件）を表示中");
	});
});
