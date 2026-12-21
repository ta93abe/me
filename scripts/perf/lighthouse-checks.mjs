/**
 * Budget / a11y evaluation for Lighthouse LHR fragments.
 * Known failures listed in `warn.audits` are warnings; anything else fails.
 *
 * @typedef {{
 *   score?: number | null,
 *   scoreDisplayMode?: string,
 *   notApplicable?: boolean,
 *   numericValue?: number,
 *   details?: { items?: { element?: string, issue?: unknown, severity?: string }[] },
 * }} LhAudit
 */

export const PERF_CATEGORIES = [
	"performance",
	"accessibility",
	"best-practices",
	"seo",
	"agentic-browsing",
];

export const A11Y_CATEGORIES = [
	"accessibility",
	"best-practices",
	"seo",
	"agentic-browsing",
];

const CATEGORY_SCORE_KEYS = [
	["performanceScore", "performance"],
	["seoScore", "seo"],
	["agenticBrowsingScore", "agentic-browsing"],
];

/** Site always serves /llms.txt. Lighthouse treats 404 as notApplicable, so the category score alone cannot catch a missing file. */
export const AGENTIC_REQUIRED_AUDITS = ["llms-txt"];

const ARD_ADVERTISED_FETCH_ISSUE =
	/Advertised ARD manifest location could not be loaded/;

const METRIC_CHECKS = [
	["lcp", "largest-contentful-paint", "ms"],
	["fcp", "first-contentful-paint", "ms"],
	["cls", "cumulative-layout-shift", ""],
	["tbt", "total-blocking-time", "ms"],
	["si", "speed-index", "ms"],
	["ttfb", "server-response-time", "ms"],
];

/**
 * @param {unknown} warn
 * @param {string} pathname
 * @returns {Set<string>}
 */
export function warnedAudits(warn, pathname) {
	const set = new Set();
	const audits = warn && typeof warn === "object" ? warn.audits : undefined;
	if (!audits || typeof audits !== "object") return set;
	for (const [id, urls] of Object.entries(audits)) {
		if (
			Array.isArray(urls) &&
			(urls.includes(pathname) || urls.includes("*"))
		) {
			set.add(id);
		}
	}
	return set;
}

function issueText(issue) {
	if (typeof issue === "string") return issue;
	if (issue && typeof issue === "object") {
		if (typeof issue.formattedDefault === "string")
			return issue.formattedDefault;
		if (typeof issue.message === "string") return issue.message;
		const id = typeof issue.id === "string" ? issue.id : "";
		if (id.includes("sourceFetchFailed") || id.includes("sourceUnavailable")) {
			return "Advertised ARD manifest location could not be loaded.";
		}
	}
	return "";
}

function isRemoteAdvertisedUrl(element) {
	if (typeof element !== "string") return false;
	try {
		const url = new URL(element);
		return (
			url.protocol === "https:" ||
			(url.protocol === "http:" &&
				url.hostname !== "localhost" &&
				url.hostname !== "127.0.0.1")
		);
	} catch {
		return false;
	}
}

/**
 * Preview Lighthouse hits canonical https://ta93abe.com ARD URLs, which
 * `connect-src 'self'` blocks. Score 0.9 with only those fetch warnings is
 * expected; schema errors and a missing local manifest stay failures.
 *
 * @param {{ score?: number | null, details?: { items?: { element?: string, issue?: unknown }[] } } | undefined} audit
 */
export function isPreviewArdFetchWarning(audit) {
	if (!audit || audit.score == null || audit.score <= 0 || audit.score >= 1) {
		return false;
	}
	const items = audit.details?.items;
	if (!Array.isArray(items) || items.length === 0) return false;
	return items.every(
		(item) =>
			isRemoteAdvertisedUrl(item.element) &&
			ARD_ADVERTISED_FETCH_ISSUE.test(issueText(item.issue)),
	);
}

function isWarnedAudit(id, audit, warnSet) {
	if (!warnSet.has(id)) return false;
	if (id === "ard-schema") return isPreviewArdFetchWarning(audit);
	return true;
}

/**
 * @param {Record<string, LhAudit>} audits
 * @param {{ auditRefs?: { id: string, weight?: number }[] } | undefined} category
 * @returns {string[]}
 */
export function failingWeightedAuditIds(audits, category) {
	if (!category?.auditRefs) return [];
	const ids = [];
	for (const ref of category.auditRefs) {
		if (!ref.weight) continue;
		const audit = audits[ref.id];
		if (audit && audit.score !== null && audit.score < 1) ids.push(ref.id);
	}
	return ids;
}

/**
 * @param {{ failures: string[], warnings: string[] }} findings
 * @param {Set<string>} warnSet
 * @param {string[]} auditIds
 * @param {string} message
 */
function pushFinding(findings, warnSet, auditIds, audits, message) {
	const warned =
		auditIds.length > 0 &&
		auditIds.every((id) => isWarnedAudit(id, audits[id], warnSet));
	if (warned) findings.warnings.push(message);
	else findings.failures.push(message);
}

function formatMetricValue(budgetKey, value) {
	return budgetKey === "cls" ? value.toFixed(3) : String(Math.round(value));
}

function metricValue(audits, id) {
	const audit = audits[id];
	if (!audit || audit.numericValue == null) return null;
	return audit.numericValue;
}

/**
 * @param {Record<string, LhAudit>} audits
 * @param {Record<string, { score?: number | null, auditRefs?: { id: string, weight?: number }[] }>} categories
 * @param {Record<string, number>} budgets
 * @param {{ pathname?: string, warn?: unknown, categoryIds?: string[] }} [options]
 */
export function checkCategoryScores(
	audits,
	categories,
	budgets,
	{ pathname = "", warn, categoryIds } = {},
) {
	const findings = { failures: [], warnings: [] };
	const warnSet = warnedAudits(warn, pathname);
	const allowed = categoryIds ? new Set(categoryIds) : null;

	for (const [budgetKey, categoryId] of CATEGORY_SCORE_KEYS) {
		if (allowed && !allowed.has(categoryId)) continue;
		const limit = budgets[budgetKey];
		if (limit == null) continue;
		const score = categories[categoryId]?.score;
		if (score == null) {
			findings.failures.push(`${budgetKey} was not measured (budget ${limit})`);
			continue;
		}
		if (score < limit) {
			const failedIds = failingWeightedAuditIds(audits, categories[categoryId]);
			const detail = failedIds.length ? ` (${failedIds.join(", ")})` : "";
			pushFinding(
				findings,
				warnSet,
				failedIds,
				audits,
				`${budgetKey}=${score.toFixed(2)} below budget ${limit}${detail}`,
			);
		}
	}

	if (!allowed || allowed.has("agentic-browsing")) {
		const required = checkRequiredAudits(
			audits,
			AGENTIC_REQUIRED_AUDITS,
			warnSet,
		);
		findings.failures.push(...required.failures);
		findings.warnings.push(...required.warnings);
	}

	return findings;
}

/**
 * @param {Record<string, LhAudit>} audits
 * @param {Record<string, number>} budgets
 */
export function checkMetricBudgets(audits, budgets) {
	const failures = [];

	for (const [budgetKey, auditId, unit] of METRIC_CHECKS) {
		const limit = budgets[budgetKey];
		if (limit == null) continue;
		const value = metricValue(audits, auditId);
		if (value == null) {
			failures.push(`${budgetKey} was not measured (budget ${limit}${unit})`);
			continue;
		}
		if (value > limit) {
			failures.push(
				`${budgetKey}=${formatMetricValue(budgetKey, value)}${unit} exceeds budget ${limit}${unit}`,
			);
		}
	}

	return failures;
}

/**
 * @param {Record<string, LhAudit>} audits
 * @param {string[]} ids
 * @param {Set<string>} warnSet
 */
export function checkRequiredAudits(audits, ids, warnSet) {
	const findings = { failures: [], warnings: [] };

	for (const id of ids) {
		const audit = audits[id];
		if (!audit) {
			findings.failures.push(`${id}: audit missing`);
			continue;
		}
		if (audit.scoreDisplayMode === "error") {
			findings.failures.push(`${id}: audit error`);
			continue;
		}
		if (audit.scoreDisplayMode === "notApplicable" || audit.notApplicable) {
			findings.failures.push(`${id}: not applicable (expected present)`);
			continue;
		}
		if (audit.score !== null && audit.score < 1) {
			pushFinding(
				findings,
				warnSet,
				[id],
				audits,
				`${id}=${audit.score} (expected pass)`,
			);
		}
	}

	return findings;
}

/**
 * @param {Record<string, LhAudit>} audits
 * @param {Record<string, { score?: number | null, auditRefs?: { id: string, weight?: number }[] }>} categories
 * @param {Record<string, number>} budgets
 * @param {{ pathname?: string, warn?: unknown, categoryIds?: string[] }} [options]
 */
export function checkBudgets(audits, categories, budgets, options = {}) {
	const categoryFindings = checkCategoryScores(
		audits,
		categories,
		budgets,
		options,
	);
	return {
		failures: [
			...categoryFindings.failures,
			...checkMetricBudgets(audits, budgets),
		],
		warnings: categoryFindings.warnings,
	};
}

/**
 * @param {Record<string, LhAudit>} audits
 * @param {Record<string, { score?: number | null, auditRefs?: { id: string, weight?: number }[] }>} categories
 * @param {{ score?: number, audits?: string[] }} a11y
 * @param {{ pathname?: string, warn?: unknown }} [options]
 */
export function checkA11y(
	audits,
	categories,
	a11y,
	{ pathname = "", warn } = {},
) {
	const findings = { failures: [], warnings: [] };
	const warnSet = warnedAudits(warn, pathname);
	const score = categories.accessibility?.score;

	if (a11y.score != null) {
		if (score == null || score < a11y.score) {
			const failedIds = failingWeightedAuditIds(
				audits,
				categories.accessibility,
			);
			const rendered = score == null ? "null" : score.toFixed(2);
			const detail = failedIds.length ? ` (${failedIds.join(", ")})` : "";
			pushFinding(
				findings,
				warnSet,
				failedIds,
				audits,
				`accessibilityScore=${rendered} below budget ${a11y.score}${detail}`,
			);
		}
	}

	for (const id of a11y.audits ?? []) {
		const audit = audits[id];
		if (!audit) {
			findings.failures.push(`${id}: audit missing`);
			continue;
		}
		if (audit.scoreDisplayMode === "error") {
			findings.failures.push(`${id}: audit error`);
			continue;
		}
		if (audit.score !== null && audit.score < 1) {
			pushFinding(
				findings,
				warnSet,
				[id],
				audits,
				`${id}=${audit.score} (expected pass)`,
			);
		}
	}

	return findings;
}

/**
 * @param {{ failures: string[], warnings: string[] }[]} parts
 */
export function mergeFindings(...parts) {
	return {
		failures: parts.flatMap((part) => part.failures),
		warnings: parts.flatMap((part) => part.warnings),
	};
}
