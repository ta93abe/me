#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** 採用に必要な最低タスク数（フィクスチャでは小さく、本番は Takumi が上げる）。 */
export const MIN_TASKS = 2;

/**
 * @typedef {{ id: string, skillA: string, skillB: string, scoreA: number, scoreB: number }} EvalTask
 * @typedef {"adopt" | "delete" | "keep-a-delete-b" | "inconclusive"} EvalDecision
 */

/**
 * ラベルをシャッフルして採点者から A/B を隠す。
 * 同じ seed なら再現する（テスト用）。
 *
 * @param {{ a: unknown, b: unknown, seed: number }} input
 */
export function blindPair(input) {
	const swap = input.seed % 2 === 1;
	return {
		X: swap ? input.b : input.a,
		Y: swap ? input.a : input.b,
		map: swap ? { X: "B", Y: "A" } : { X: "A", Y: "B" },
	};
}

/**
 * 採点者の X/Y スコアを A/B に戻す。
 *
 * @param {{ map: { X: string, Y: string }, scoreX: number, scoreY: number }} input
 */
export function unblindScores(input) {
	const scoreA = input.map.X === "A" ? input.scoreX : input.scoreY;
	const scoreB = input.map.X === "B" ? input.scoreX : input.scoreY;
	return { scoreA, scoreB };
}

/**
 * @param {EvalTask[]} tasks
 */
export function summarize(tasks) {
	if (tasks.length === 0) {
		return {
			n: 0,
			meanA: 0,
			meanB: 0,
			lift: 0,
			decision: /** @type {EvalDecision} */ ("inconclusive"),
			reason: "no-tasks",
		};
	}
	const meanA =
		tasks.reduce((sum, task) => sum + task.scoreA, 0) / tasks.length;
	const meanB =
		tasks.reduce((sum, task) => sum + task.scoreB, 0) / tasks.length;
	const lift = meanB - meanA;
	/** @type {EvalDecision} */
	let decision;
	/** @type {string} */
	let reason;
	if (tasks.length < MIN_TASKS) {
		decision = "inconclusive";
		reason = "below-min-tasks";
	} else if (lift > 0) {
		decision = "adopt";
		reason = "positive-lift";
	} else {
		decision = "keep-a-delete-b";
		reason = "zero-or-negative-lift";
	}
	return {
		n: tasks.length,
		meanA,
		meanB,
		lift,
		decision,
		reason,
	};
}

/**
 * @param {string} raw
 * @param {(id: string) => number} seedFor
 */
export function runFixtureEval(raw, seedFor = defaultSeed) {
	const parsed = JSON.parse(raw);
	const tasks = (parsed.tasks ?? []).map((task) => {
		const blinded = blindPair({
			a: task.skillA,
			b: task.skillB,
			seed: seedFor(task.id),
		});
		// フィクスチャは既知スコアを持つ。盲目ラベルだけ検証する。
		const scores = unblindScores({
			map: blinded.map,
			scoreX: blinded.map.X === "A" ? task.scoreA : task.scoreB,
			scoreY: blinded.map.Y === "A" ? task.scoreA : task.scoreB,
		});
		return {
			id: task.id,
			skillA: task.skillA,
			skillB: task.skillB,
			...scores,
			blindMap: blinded.map,
		};
	});
	return { tasks, summary: summarize(tasks) };
}

function defaultSeed(id) {
	let n = 0;
	for (const ch of id) {
		n = (n * 31 + ch.charCodeAt(0)) >>> 0;
	}
	return n;
}

export function loadDefaultFixture(root) {
	return readFileSync(
		join(root, "scripts/agent-setup/fixtures/eval-tasks.json"),
		"utf8",
	);
}

export function main(argv = process.argv.slice(2)) {
	const here = dirname(fileURLToPath(import.meta.url));
	const root = resolve(here, "../..");
	let raw = loadDefaultFixture(root);
	for (let i = 0; i < argv.length; i += 1) {
		if (argv[i] === "--fixture") {
			raw = readFileSync(argv[i + 1], "utf8");
		}
	}
	const result = runFixtureEval(raw);
	console.log(
		JSON.stringify(
			{ mode: "shadow", ...result.summary, tasks: result.tasks },
			null,
			"\t",
		),
	);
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
