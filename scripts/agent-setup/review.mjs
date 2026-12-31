#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MAX_REVIEW_ROUNDS = 2;

/** @typedef {"reproduced" | "opinion" | "style" | "nit"} FindingKind */

/**
 * 再現できた問題だけが止める。証拠が無い "reproduced" は止めない。
 *
 * @param {Array<{ kind?: string, reproduced?: boolean, evidence?: string }>} findings
 */
export function blockingFindings(findings) {
	return (findings ?? []).filter(
		(finding) =>
			finding.kind === "reproduced" &&
			finding.reproduced === true &&
			Boolean(finding.evidence && String(finding.evidence).trim()),
	);
}

/**
 * @param {{
 *   builder?: string,
 *   reviewer?: string,
 *   round?: number,
 *   maxRounds?: number,
 *   findings?: Array<{ kind?: string, reproduced?: boolean, evidence?: string }>,
 * }} report
 */
export function assessReview(report) {
	const errors = [];
	const builder = report.builder?.trim() ?? "";
	const reviewer = report.reviewer?.trim() ?? "";
	const round = Number(report.round ?? 1);
	const maxRounds = Number(report.maxRounds ?? MAX_REVIEW_ROUNDS);

	if (!builder) {
		errors.push("missing-actor");
	}
	if (builder && reviewer && builder === reviewer) {
		errors.push("self-review");
	}
	const pending = Boolean(builder) && !reviewer;
	if (!Number.isFinite(round) || round < 1) {
		errors.push("invalid-round");
	} else if (round > maxRounds) {
		errors.push("round-cap");
	}

	const blocking = blockingFindings(report.findings ?? []);
	return {
		ok: errors.length === 0,
		pending,
		errors,
		blocking,
		wouldBlockMerge: blocking.length > 0,
		maxRounds,
		round,
		builder,
		reviewer,
	};
}

/**
 * GitHub の reviews 配列からプロトコル入力を作る。
 * レビューがまだ無い PR は shadow では missing-actor になる（止めない）。
 *
 * @param {{
 *   builder: string,
 *   reviews?: Array<{ user?: { login?: string }, state?: string }>,
 * }} input
 */
export function reportFromGithub({ builder, reviews = [] }) {
	const submitted = reviews.filter((review) =>
		["APPROVED", "CHANGES_REQUESTED", "COMMENTED"].includes(review.state ?? ""),
	);
	const reviewer = submitted[0]?.user?.login ?? "";
	const round = Math.min(submitted.length, MAX_REVIEW_ROUNDS + 5);
	return {
		builder,
		reviewer,
		round: submitted.length === 0 ? 1 : round,
		maxRounds: MAX_REVIEW_ROUNDS,
		findings: [],
	};
}

function parseArgv(argv) {
	/** @type {Record<string, string>} */
	const out = {};
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === "--report" || arg === "--builder" || arg === "--reviews") {
			out[arg.slice(2)] = argv[i + 1] ?? "";
			i += 1;
		}
	}
	return out;
}

export function main(argv = process.argv.slice(2)) {
	const args = parseArgv(argv);
	/** @type {Parameters<typeof assessReview>[0]} */
	let report;
	if (args.report) {
		report = JSON.parse(readFileSync(args.report, "utf8"));
	} else if (args.reviews) {
		report = reportFromGithub({
			builder: args.builder || process.env.SHADOW_BUILDER || "",
			reviews: JSON.parse(readFileSync(args.reviews, "utf8")),
		});
	} else {
		report = reportFromGithub({
			builder: process.env.SHADOW_BUILDER || "",
			reviews: JSON.parse(process.env.SHADOW_REVIEWS_JSON || "[]"),
		});
	}
	const result = assessReview(report);
	console.log(JSON.stringify({ mode: "shadow", ...result }, null, "\t"));
	if (!result.ok || result.wouldBlockMerge) {
		process.exitCode = 1;
	}
	return result;
}

function isMain() {
	const here = fileURLToPath(import.meta.url);
	const invoked = process.argv[1] ? resolve(process.argv[1]) : "";
	return here === invoked;
}

if (isMain()) {
	main();
}
