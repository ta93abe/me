import { describe, expect, it } from "vitest";

import { assessReview, blockingFindings, reportFromGithub } from "./review.mjs";

describe("blockingFindings", () => {
	it("keeps only reproduced issues with evidence", () => {
		expect(
			blockingFindings([
				{
					kind: "reproduced",
					reproduced: true,
					evidence: "pnpm test:run が src/x.test.ts で落ちる",
				},
				{ kind: "reproduced", reproduced: true, evidence: "   " },
				{ kind: "opinion", reproduced: false, evidence: "名前が気になる" },
				{ kind: "style", reproduced: true, evidence: "スペース" },
			]),
		).toHaveLength(1);
	});
});

describe("assessReview", () => {
	it("rejects self-review and round overflow, not pending review", () => {
		expect(
			assessReview({
				builder: "grok-4.6",
				reviewer: "grok-4.6",
				round: 1,
				findings: [],
			}).errors,
		).toContain("self-review");

		expect(
			assessReview({
				builder: "grok-4.6",
				reviewer: "claude-fable",
				round: 3,
				findings: [],
			}).errors,
		).toContain("round-cap");

		const pending = assessReview({
			builder: "grok-4.6",
			reviewer: "",
			round: 1,
			findings: [],
		});
		expect(pending.ok).toBe(true);
		expect(pending.pending).toBe(true);
		expect(pending.wouldBlockMerge).toBe(false);
	});

	it("wouldBlockMerge only for live repros", () => {
		const result = assessReview({
			builder: "grok-4.6",
			reviewer: "claude-fable",
			round: 1,
			findings: [
				{ kind: "nit", reproduced: false, evidence: "import 順" },
				{
					kind: "reproduced",
					reproduced: true,
					evidence: "curl /about/ が 500",
				},
			],
		});
		expect(result.ok).toBe(true);
		expect(result.wouldBlockMerge).toBe(true);
		expect(result.blocking).toHaveLength(1);
	});
});

describe("reportFromGithub", () => {
	it("takes the first submitted review as the independent reviewer", () => {
		const report = reportFromGithub({
			builder: "ta93abe",
			reviews: [
				{ user: { login: "ta93abe" }, state: "PENDING" },
				{ user: { login: "review-bot" }, state: "CHANGES_REQUESTED" },
			],
		});
		expect(report.reviewer).toBe("review-bot");
		expect(report.round).toBe(1);
	});
});
