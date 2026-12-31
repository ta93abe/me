import { describe, expect, it } from "vitest";

import {
	ENFORCE_MODE,
	SHADOW_MODE,
	assertExactSha,
	bisectFailing,
	canWriteMain,
	isMergeCommit,
	planBatches,
	simulateLand,
} from "./serializer.mjs";

const commits = [
	{ sha: "a1" },
	{ sha: "a2" },
	{ sha: "a3" },
	{ sha: "a4" },
	{ sha: "a5" },
	{ sha: "a6" },
	{ sha: "a7" },
	{ sha: "a8" },
];

describe("planBatches", () => {
	it("splits into small batches in order", () => {
		expect(
			planBatches(commits, { batchSize: 3 }).map((b) => b.map((c) => c.sha)),
		).toEqual([
			["a1", "a2", "a3"],
			["a4", "a5", "a6"],
			["a7", "a8"],
		]);
	});
});

describe("bisectFailing", () => {
	it("finds the first failure in O(log N) probes", () => {
		const failingAt = "a6";
		const isFailing = (commit: { sha: string }) =>
			commits.findIndex((c) => c.sha === commit.sha) >=
			commits.findIndex((c) => c.sha === failingAt);
		const result = bisectFailing(commits, isFailing);
		expect(result.failing?.sha).toBe("a6");
		expect(result.probes.length).toBeLessThanOrEqual(
			Math.ceil(Math.log2(commits.length)) + 1,
		);
		expect(result.probes.length).toBeLessThan(commits.length);
	});
});

describe("assertExactSha / canWriteMain", () => {
	it("refuses a SHA mismatch and never writes main in shadow", () => {
		expect(() => assertExactSha({ requested: "aaa", resolved: "bbb" })).toThrow(
			/mismatch/,
		);
		expect(assertExactSha({ requested: "aaa", resolved: "aaa" })).toBe("aaa");
		expect(
			canWriteMain({
				mode: SHADOW_MODE,
				allowMainWrite: true,
				targetRef: "main",
			}),
		).toBe(false);
		expect(
			canWriteMain({
				mode: ENFORCE_MODE,
				allowMainWrite: true,
				targetRef: "main",
			}),
		).toBe(true);
		expect(
			canWriteMain({
				mode: ENFORCE_MODE,
				allowMainWrite: false,
				targetRef: "main",
			}),
		).toBe(false);
	});
});

describe("isMergeCommit", () => {
	it("detects two parents", () => {
		expect(isMergeCommit("tree abc\nparent aaa\nparent bbb\nauthor x\n")).toBe(
			true,
		);
		expect(isMergeCommit("tree abc\nparent aaa\nauthor x\n")).toBe(false);
	});
});

describe("simulateLand", () => {
	it("plans a land but does not write main in shadow", () => {
		const report = simulateLand(commits.slice(0, 3), {
			mode: SHADOW_MODE,
			exactSha: "tip",
			resolvedSha: "tip",
			batchSize: 4,
		});
		expect(report.wroteMain).toBe(false);
		expect(report.wouldLand).toEqual(["a1", "a2", "a3"]);
		expect(report.notes.join(" ")).toMatch(/did not write main/);
	});

	it("isolates the bad SHA in a failing batch", () => {
		const report = simulateLand(commits.slice(0, 4), {
			mode: SHADOW_MODE,
			exactSha: "tip",
			resolvedSha: "tip",
			batchSize: 4,
			isFailing: (commit) => commit.sha === "a3" || commit.sha === "a4",
		});
		expect(report.wroteMain).toBe(false);
		expect(report.wouldReject).toContain("a3");
		expect(report.wouldLand).toEqual(["a1", "a2"]);
	});
});
