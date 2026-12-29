import { describe, expect, it } from "vitest";

import budgets from "../../perf/budgets.json" with { type: "json" };
import {
	A11Y_CATEGORIES,
	AGENTIC_REQUIRED_AUDITS,
	checkA11y,
	checkBudgets,
	failingWeightedAuditIds,
	isPreviewArdFetchWarning,
	PERF_CATEGORIES,
	warnedAudits,
} from "./lighthouse-checks.mjs";

const previewArdSchema = {
	score: 0.9,
	details: {
		items: [
			{
				element: "https://ta93abe.com/.well-known/ai-catalog.json",
				issue: "Advertised ARD manifest location could not be loaded.",
				severity: "Low",
			},
		],
	},
};

const seoCategory = {
	score: 0.92,
	auditRefs: [
		{ id: "link-text", weight: 1 },
		{ id: "robots-txt", weight: 1 },
		{ id: "structured-data", weight: 0 },
	],
};

const passingCategories = {
	performance: { score: 1, auditRefs: [] },
	seo: {
		score: 1,
		auditRefs: [
			{ id: "link-text", weight: 1 },
			{ id: "robots-txt", weight: 1 },
		],
	},
	"agentic-browsing": { score: 1, auditRefs: [{ id: "llms-txt", weight: 1 }] },
	accessibility: { score: 1, auditRefs: [{ id: "color-contrast", weight: 1 }] },
};

const passingAudits = {
	"link-text": { score: 1 },
	"robots-txt": { score: 1 },
	"llms-txt": { score: 1 },
	"color-contrast": { score: 1 },
	"largest-contentful-paint": { numericValue: 800, score: 1 },
	"first-contentful-paint": { numericValue: 400, score: 1 },
	"cumulative-layout-shift": { numericValue: 0, score: 1 },
	"total-blocking-time": { numericValue: 10, score: 1 },
	"speed-index": { numericValue: 900, score: 1 },
	"server-response-time": { numericValue: 50, score: 1 },
};

const warn = {
	audits: {
		"link-text": ["/"],
		"label-content-name-mismatch": ["/about/", "/works/"],
		"ard-schema": ["*"],
	},
};

describe("budgets.json contract (TA-2672)", () => {
	it("gates seo and agentic-browsing at 1 and covers the main a11y pages", () => {
		expect(budgets.budgets.seoScore).toBe(1);
		expect(budgets.budgets.agenticBrowsingScore).toBe(1);
		expect(budgets.a11y.urls).toEqual(
			expect.arrayContaining([
				"/blog/snowflake-world-tour-tokyo-2026/",
				"/about/",
				"/works/",
				"/talks/",
			]),
		);
		expect(budgets.a11y.audits).toContain("label-content-name-mismatch");
		expect(PERF_CATEGORIES).toContain("seo");
		expect(PERF_CATEGORIES).toContain("agentic-browsing");
		expect(A11Y_CATEGORIES).toContain("seo");
		expect(A11Y_CATEGORIES).toContain("agentic-browsing");
		expect(AGENTIC_REQUIRED_AUDITS).toEqual(["llms-txt"]);
	});

	it("warns known TA-2621 / TA-2622 failures and preview ard-schema", () => {
		expect(budgets.warn.audits["link-text"]).toEqual(["/"]);
		expect(budgets.warn.audits["label-content-name-mismatch"]).toEqual([
			"/about/",
			"/works/",
		]);
		expect(budgets.warn.audits["ard-schema"]).toEqual(["*"]);
	});
});

describe("warnedAudits", () => {
	it("returns audit ids listed for the pathname, including *", () => {
		expect([...warnedAudits(warn, "/")]).toEqual(["link-text", "ard-schema"]);
		expect([...warnedAudits(warn, "/about/")]).toEqual([
			"label-content-name-mismatch",
			"ard-schema",
		]);
		expect([...warnedAudits(warn, "/blog/")]).toEqual(["ard-schema"]);
	});
});

describe("isPreviewArdFetchWarning", () => {
	it("accepts score 0.9 with only remote advertised fetch failures", () => {
		expect(isPreviewArdFetchWarning(previewArdSchema)).toBe(true);
	});

	it("rejects schema errors and same-origin fetch failures", () => {
		expect(
			isPreviewArdFetchWarning({
				score: 0,
				details: {
					items: [
						{
							element: "$.host",
							issue: "required property 'name' is missing",
						},
					],
				},
			}),
		).toBe(false);
		expect(
			isPreviewArdFetchWarning({
				score: 0.9,
				details: {
					items: [
						{
							element: "http://127.0.0.1:4321/.well-known/ard.json",
							issue: "Advertised ARD manifest location could not be loaded.",
						},
					],
				},
			}),
		).toBe(false);
	});
});

describe("failingWeightedAuditIds", () => {
	it("ignores zero-weight audits", () => {
		expect(
			failingWeightedAuditIds(
				{ "link-text": { score: 0 }, "structured-data": { score: 0 } },
				seoCategory,
			),
		).toEqual(["link-text"]);
	});
});

describe("checkBudgets", () => {
	const metricBudgets = {
		performanceScore: 0.9,
		seoScore: 1,
		agenticBrowsingScore: 1,
		lcp: 2500,
		fcp: 1800,
		cls: 0.1,
		tbt: 250,
		ttfb: 800,
		si: 3000,
	};

	it("passes when category scores and metrics are within budget", () => {
		expect(
			checkBudgets(passingAudits, passingCategories, metricBudgets, {
				pathname: "/",
				warn,
				categoryIds: PERF_CATEGORIES,
			}),
		).toEqual({ failures: [], warnings: [] });
	});

	it("warns home seoScore when only link-text fails (TA-2621)", () => {
		const result = checkBudgets(
			{ ...passingAudits, "link-text": { score: 0 } },
			{
				...passingCategories,
				seo: seoCategory,
			},
			metricBudgets,
			{ pathname: "/", warn, categoryIds: PERF_CATEGORIES },
		);
		expect(result.failures).toEqual([]);
		expect(result.warnings).toEqual([
			"seoScore=0.92 below budget 1 (link-text)",
		]);
	});

	it("fails home seoScore when a new SEO audit fails alongside link-text", () => {
		const result = checkBudgets(
			{
				...passingAudits,
				"link-text": { score: 0 },
				"robots-txt": { score: 0 },
			},
			{
				...passingCategories,
				seo: { ...seoCategory, score: 0.85 },
			},
			metricBudgets,
			{ pathname: "/", warn, categoryIds: PERF_CATEGORIES },
		);
		expect(result.warnings).toEqual([]);
		expect(result.failures).toEqual([
			"seoScore=0.85 below budget 1 (link-text, robots-txt)",
		]);
	});

	it("fails seoScore on pages that are not warned", () => {
		const result = checkBudgets(
			{ ...passingAudits, "link-text": { score: 0 } },
			{ ...passingCategories, seo: seoCategory },
			metricBudgets,
			{ pathname: "/blog/", warn, categoryIds: PERF_CATEGORIES },
		);
		expect(result.failures).toEqual([
			"seoScore=0.92 below budget 1 (link-text)",
		]);
		expect(result.warnings).toEqual([]);
	});

	it("warns agenticBrowsingScore when only ard-schema fails on preview", () => {
		const result = checkBudgets(
			{ ...passingAudits, "ard-schema": previewArdSchema },
			{
				...passingCategories,
				"agentic-browsing": {
					score: 0.98,
					auditRefs: [
						{ id: "ard-schema", weight: 1 },
						{ id: "llms-txt", weight: 1 },
					],
				},
			},
			metricBudgets,
			{ pathname: "/", warn, categoryIds: PERF_CATEGORIES },
		);
		expect(result.failures).toEqual([]);
		expect(result.warnings).toEqual([
			"agenticBrowsingScore=0.98 below budget 1 (ard-schema)",
		]);
	});

	it("fails agenticBrowsingScore when a new agentic audit fails with ard-schema", () => {
		const result = checkBudgets(
			{
				...passingAudits,
				"ard-schema": previewArdSchema,
				"llms-txt": { score: 0 },
			},
			{
				...passingCategories,
				"agentic-browsing": {
					score: 0.85,
					auditRefs: [
						{ id: "ard-schema", weight: 1 },
						{ id: "llms-txt", weight: 1 },
					],
				},
			},
			metricBudgets,
			{ pathname: "/", warn, categoryIds: PERF_CATEGORIES },
		);
		expect(result.warnings).toEqual([]);
		expect(result.failures).toEqual([
			"agenticBrowsingScore=0.85 below budget 1 (ard-schema, llms-txt)",
			"llms-txt=0 (expected pass)",
		]);
	});

	it("fails ard-schema when the local manifest is invalid, even if warned", () => {
		const result = checkBudgets(
			{
				...passingAudits,
				"ard-schema": {
					score: 0,
					details: {
						items: [
							{
								element: "$.host",
								issue: "required property 'name' is missing",
								severity: "Error",
							},
						],
					},
				},
			},
			{
				...passingCategories,
				"agentic-browsing": {
					score: 0.8,
					auditRefs: [
						{ id: "ard-schema", weight: 1 },
						{ id: "llms-txt", weight: 1 },
					],
				},
			},
			metricBudgets,
			{ pathname: "/", warn, categoryIds: PERF_CATEGORIES },
		);
		expect(result.warnings).toEqual([]);
		expect(result.failures).toEqual([
			"agenticBrowsingScore=0.80 below budget 1 (ard-schema)",
		]);
	});

	it("fails llms-txt when Lighthouse marks a 404 as notApplicable", () => {
		const result = checkBudgets(
			{
				...passingAudits,
				"llms-txt": { score: 1, scoreDisplayMode: "notApplicable" },
			},
			passingCategories,
			metricBudgets,
			{ pathname: "/", warn, categoryIds: PERF_CATEGORIES },
		);
		expect(result.failures).toEqual([
			"llms-txt: not applicable (expected present)",
		]);
	});

	it("fails when llms-txt was not measured", () => {
		const { "llms-txt": _llms, ...audits } = passingAudits;
		expect(_llms).toBeDefined();
		const result = checkBudgets(audits, passingCategories, metricBudgets, {
			pathname: "/",
			warn,
			categoryIds: PERF_CATEGORIES,
		});
		expect(result.failures).toEqual(["llms-txt: audit missing"]);
	});

	it("fails when agentic-browsing was not measured", () => {
		const { "agentic-browsing": _agentic, ...categories } = passingCategories;
		expect(_agentic).toBeDefined();
		const result = checkBudgets(passingAudits, categories, metricBudgets, {
			pathname: "/",
			warn,
			categoryIds: PERF_CATEGORIES,
		});
		expect(result.failures).toEqual([
			"agenticBrowsingScore was not measured (budget 1)",
		]);
	});

	it("skips performanceScore on a11y-only category sets", () => {
		const { performance: _performance, ...categories } = passingCategories;
		expect(_performance).toBeDefined();
		const result = checkBudgets(passingAudits, categories, metricBudgets, {
			pathname: "/about/",
			warn,
			categoryIds: A11Y_CATEGORIES,
		});
		expect(result.failures).toEqual([]);
	});
});

describe("checkA11y", () => {
	const a11y = {
		score: 1,
		audits: [
			"link-name",
			"color-contrast",
			"target-size",
			"errors-in-console",
			"label-content-name-mismatch",
		],
	};

	const passingA11yAudits = {
		"link-name": { score: 1 },
		"color-contrast": { score: 1 },
		"target-size": { score: 1 },
		"errors-in-console": { score: 1 },
		"label-content-name-mismatch": { score: 1 },
	};

	it("warns label-content-name-mismatch on listed pages (TA-2622)", () => {
		const result = checkA11y(
			{ ...passingA11yAudits, "label-content-name-mismatch": { score: 0 } },
			passingCategories,
			a11y,
			{ pathname: "/about/", warn },
		);
		expect(result.failures).toEqual([]);
		expect(result.warnings).toEqual([
			"label-content-name-mismatch=0 (expected pass)",
		]);
	});

	it("fails label-content-name-mismatch on pages that are not warned", () => {
		const result = checkA11y(
			{ ...passingA11yAudits, "label-content-name-mismatch": { score: 0 } },
			passingCategories,
			a11y,
			{ pathname: "/blog/snowflake-world-tour-tokyo-2026/", warn },
		);
		expect(result.failures).toEqual([
			"label-content-name-mismatch=0 (expected pass)",
		]);
		expect(result.warnings).toEqual([]);
	});

	it("still fails other a11y audits on warned pages", () => {
		const result = checkA11y(
			{ ...passingA11yAudits, "color-contrast": { score: 0 } },
			{
				...passingCategories,
				accessibility: {
					score: 0.8,
					auditRefs: [{ id: "color-contrast", weight: 1 }],
				},
			},
			a11y,
			{ pathname: "/about/", warn },
		);
		expect(result.failures).toEqual(
			expect.arrayContaining([
				"accessibilityScore=0.80 below budget 1 (color-contrast)",
				"color-contrast=0 (expected pass)",
			]),
		);
		expect(result.warnings).toEqual([]);
	});

	it("fails when a listed audit is missing", () => {
		const result = checkA11y(
			{ "link-name": { score: 1 } },
			passingCategories,
			{ score: 1, audits: ["link-name", "label-content-name-mismatch"] },
			{ pathname: "/about/", warn },
		);
		expect(result.failures).toEqual([
			"label-content-name-mismatch: audit missing",
		]);
	});
});
