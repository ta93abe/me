/**
 * Run Lighthouse (lab) against a local or remote base URL and enforce budgets.
 *
 * Env:
 *   PERF_BASE_URL  (default: http://127.0.0.1:4321)
 *   PERF_OUT_DIR   (default: perf-results)
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { launch } from "chrome-launcher";
import lighthouse from "lighthouse";

import {
	A11Y_CATEGORIES,
	checkA11y,
	checkBudgets,
	checkCategoryScores,
	mergeFindings,
	PERF_CATEGORIES,
} from "./lighthouse-checks.mjs";

const root = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);
const outDir = process.env.PERF_OUT_DIR
	? path.resolve(process.env.PERF_OUT_DIR)
	: path.join(root, "perf-results");

const baseUrl = (process.env.PERF_BASE_URL || "http://127.0.0.1:4321").replace(
	/\/+$/,
	"",
);

async function loadBudgets() {
	const raw = await readFile(path.join(root, "perf/budgets.json"), "utf8");
	return JSON.parse(raw);
}

function pathnameToSlug(pathname) {
	return pathname.replace(/^\/+|\/+$/g, "").replaceAll("/", "_") || "home";
}

function metricValue(audits, id) {
	const audit = audits[id];
	if (!audit || audit.numericValue == null) return null;
	return audit.numericValue;
}

function formatScore(score) {
	return score == null ? "n/a" : score.toFixed(2);
}

function logFindings(pathname, findings, allFailures, allWarnings) {
	for (const failure of findings.failures) {
		allFailures.push(`${pathname}: ${failure}`);
		console.error(`  ✗ ${failure}`);
	}
	for (const warning of findings.warnings) {
		allWarnings.push(`${pathname}: ${warning}`);
		console.warn(`  ⚠ ${warning}`);
	}
	if (!findings.failures.length && !findings.warnings.length) {
		return "pass";
	}
	if (findings.failures.length) return "fail";
	return "warn";
}

async function main() {
	const config = await loadBudgets();
	await mkdir(outDir, { recursive: true });

	const chrome = await launch({
		chromePath: process.env.CHROME_PATH || undefined,
		chromeFlags: ["--headless", "--no-sandbox", "--disable-gpu"],
	});

	const summary = [];
	const allFailures = [];
	const allWarnings = [];
	const warn = config.warn;

	try {
		for (const pathname of config.urls) {
			const url = `${baseUrl}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
			console.log(`[lh] Auditing ${url}`);

			// preview / localhost は実ネットワーク遅延がほぼ無いので、
			// mobile 3G シミュレーションではなく provided（スロットルなし）で計測し、
			// コード変更によるラボ指標のデグレを検知する。
			const result = await lighthouse(url, {
				port: chrome.port,
				output: ["json", "html"],
				logLevel: "error",
				onlyCategories: PERF_CATEGORIES,
				formFactor: "desktop",
				screenEmulation: {
					mobile: false,
					width: 1350,
					height: 940,
					deviceScaleFactor: 1,
					disabled: false,
				},
				throttlingMethod: "provided",
			});

			if (!result?.lhr) {
				allFailures.push(`${pathname}: lighthouse returned no result`);
				continue;
			}

			const { lhr, report } = result;
			const slug = pathnameToSlug(pathname);
			const jsonPath = path.join(outDir, `lighthouse-${slug}.json`);
			const htmlPath = path.join(outDir, `lighthouse-${slug}.html`);

			await writeFile(jsonPath, JSON.stringify(lhr, null, "\t"));
			const html = Array.isArray(report) ? report[1] : report;
			if (typeof html === "string") {
				await writeFile(htmlPath, html);
			}

			const findings = checkBudgets(
				lhr.audits,
				lhr.categories,
				config.budgets,
				{ pathname, warn, categoryIds: PERF_CATEGORIES },
			);
			if (lhr.runtimeError?.code) {
				findings.failures.unshift(
					`runtimeError=${lhr.runtimeError.code}: ${lhr.runtimeError.message ?? ""}`,
				);
			}
			const row = {
				url,
				performanceScore: lhr.categories.performance?.score ?? null,
				seoScore: lhr.categories.seo?.score ?? null,
				agenticBrowsingScore: lhr.categories["agentic-browsing"]?.score ?? null,
				lcp: metricValue(lhr.audits, "largest-contentful-paint"),
				fcp: metricValue(lhr.audits, "first-contentful-paint"),
				cls: metricValue(lhr.audits, "cumulative-layout-shift"),
				tbt: metricValue(lhr.audits, "total-blocking-time"),
				failures: findings.failures,
				warnings: findings.warnings,
			};
			summary.push(row);

			console.log(
				`[lh] ${pathname} perf=${formatScore(row.performanceScore)} seo=${formatScore(row.seoScore)} agentic=${formatScore(row.agenticBrowsingScore)} LCP=${Math.round(row.lcp ?? 0)}ms CLS=${row.cls}`,
			);
			const status = logFindings(pathname, findings, allFailures, allWarnings);
			if (status === "pass") console.log("  ✓ within budgets");
		}

		for (const pathname of config.a11y?.urls ?? []) {
			const url = `${baseUrl}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
			console.log(`[lh] A11y ${url}`);

			const result = await lighthouse(url, {
				port: chrome.port,
				output: ["json", "html"],
				logLevel: "error",
				onlyCategories: A11Y_CATEGORIES,
				formFactor: "mobile",
				screenEmulation: {
					mobile: true,
					width: 412,
					height: 823,
					deviceScaleFactor: 1.75,
					disabled: false,
				},
				throttlingMethod: "provided",
			});

			if (!result?.lhr) {
				allFailures.push(`${pathname}: lighthouse a11y returned no result`);
				continue;
			}

			const { lhr, report } = result;
			const slug = `a11y_${pathnameToSlug(pathname)}`;
			const jsonPath = path.join(outDir, `lighthouse-${slug}.json`);
			const htmlPath = path.join(outDir, `lighthouse-${slug}.html`);

			await writeFile(jsonPath, JSON.stringify(lhr, null, "\t"));
			const html = Array.isArray(report) ? report[1] : report;
			if (typeof html === "string") {
				await writeFile(htmlPath, html);
			}

			const findings = mergeFindings(
				checkCategoryScores(lhr.audits, lhr.categories, config.budgets, {
					pathname,
					warn,
					categoryIds: A11Y_CATEGORIES,
				}),
				checkA11y(lhr.audits, lhr.categories, config.a11y, {
					pathname,
					warn,
				}),
			);
			if (lhr.runtimeError?.code) {
				findings.failures.unshift(
					`runtimeError=${lhr.runtimeError.code}: ${lhr.runtimeError.message ?? ""}`,
				);
			}
			const row = {
				url,
				accessibilityScore: lhr.categories.accessibility?.score ?? null,
				bestPracticesScore: lhr.categories["best-practices"]?.score ?? null,
				seoScore: lhr.categories.seo?.score ?? null,
				agenticBrowsingScore: lhr.categories["agentic-browsing"]?.score ?? null,
				failures: findings.failures,
				warnings: findings.warnings,
			};
			summary.push(row);

			console.log(
				`[lh] ${pathname} a11y=${formatScore(row.accessibilityScore)} bp=${formatScore(row.bestPracticesScore)} seo=${formatScore(row.seoScore)} agentic=${formatScore(row.agenticBrowsingScore)}`,
			);
			const status = logFindings(pathname, findings, allFailures, allWarnings);
			if (status === "pass") console.log("  ✓ a11y audits pass");
		}
	} finally {
		chrome.kill();
	}

	const summaryPath = path.join(outDir, "lighthouse-summary.json");
	await writeFile(
		summaryPath,
		JSON.stringify(
			{
				generatedAt: new Date().toISOString(),
				baseUrl,
				budgets: config.budgets,
				warn,
				summary,
			},
			null,
			"\t",
		),
	);
	console.log(`[lh] Wrote ${summaryPath}`);

	if (allWarnings.length) {
		console.warn(
			`[lh] Budget warnings:\n${allWarnings.map((item) => `- ${item}`).join("\n")}`,
		);
		if (process.env.GITHUB_ACTIONS) {
			for (const warning of allWarnings) {
				console.warn(`::warning::${warning}`);
			}
		}
	}

	if (allFailures.length) {
		console.error(
			`[lh] Budget failures:\n${allFailures.map((item) => `- ${item}`).join("\n")}`,
		);
		if (process.env.GITHUB_ACTIONS) {
			for (const failure of allFailures) {
				console.error(`::error::${failure}`);
			}
		}
		process.exit(1);
	}
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
