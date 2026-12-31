import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
	blindPair,
	runFixtureEval,
	summarize,
	unblindScores,
} from "./eval.mjs";

describe("blinding", () => {
	it("hides A/B behind X/Y and restores scores", () => {
		const even = blindPair({ a: "skill-a", b: "skill-b", seed: 2 });
		expect(even).toEqual({
			X: "skill-a",
			Y: "skill-b",
			map: { X: "A", Y: "B" },
		});
		const odd = blindPair({ a: "skill-a", b: "skill-b", seed: 3 });
		expect(odd.map).toEqual({ X: "B", Y: "A" });
		expect(unblindScores({ map: odd.map, scoreX: 0.2, scoreY: 0.9 })).toEqual({
			scoreA: 0.9,
			scoreB: 0.2,
		});
	});
});

describe("summarize", () => {
	it("adopts positive lift and deletes zero-lift candidates", () => {
		expect(
			summarize([
				{ id: "t1", skillA: "a", skillB: "b", scoreA: 0.4, scoreB: 0.8 },
				{ id: "t2", skillA: "a", skillB: "b", scoreA: 0.5, scoreB: 0.7 },
			]),
		).toMatchObject({ decision: "adopt", reason: "positive-lift" });

		expect(
			summarize([
				{ id: "t1", skillA: "a", skillB: "b", scoreA: 0.9, scoreB: 0.9 },
				{ id: "t2", skillA: "a", skillB: "b", scoreA: 0.8, scoreB: 0.7 },
			]),
		).toMatchObject({
			decision: "keep-a-delete-b",
			reason: "zero-or-negative-lift",
		});
	});
});

describe("runFixtureEval", () => {
	it("runs the repo fixture: one lift, one zero-lift delete", () => {
		const raw = readFileSync(
			join(dirname(fileURLToPath(import.meta.url)), "fixtures/eval-tasks.json"),
			"utf8",
		);
		const result = runFixtureEval(raw);
		expect(result.summary.n).toBe(2);
		expect(result.summary.decision).toBe("adopt");
		const zero = result.tasks.find(
			(task) => task.id === "zero-lift-prose-rule",
		);
		expect(zero?.scoreA).toBe(zero?.scoreB);
	});
});
