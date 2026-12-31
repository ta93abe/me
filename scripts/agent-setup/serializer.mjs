#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const SHADOW_MODE = "shadow";
export const ENFORCE_MODE = "enforce";
export const DEFAULT_BATCH_SIZE = 4;

/**
 * @typedef {{ sha: string, subject?: string }} QueueCommit
 */

/**
 * 小さなバッチに切る。順序は古い → 新しい（main に載せる順）。
 *
 * @param {QueueCommit[]} commits
 * @param {{ batchSize?: number }} [opts]
 */
export function planBatches(commits, opts = {}) {
	const batchSize = opts.batchSize ?? DEFAULT_BATCH_SIZE;
	if (batchSize < 1) {
		throw new Error("batchSize must be >= 1");
	}
	const batches = [];
	for (let i = 0; i < commits.length; i += batchSize) {
		batches.push(commits.slice(i, i + batchSize));
	}
	return batches;
}

/**
 * 失敗したバッチから最初の悪いコミットを O(log N) で特定する。
 * `isFailing(commit)` が true ならその点は失敗。バッチ全体が失敗している前提。
 *
 * @param {QueueCommit[]} commits
 * @param {(commit: QueueCommit) => boolean} isFailing
 * @returns {{ failing: QueueCommit | null, probes: string[] }}
 */
export function bisectFailing(commits, isFailing) {
	const probes = [];
	if (commits.length === 0) {
		return { failing: null, probes };
	}
	let lo = 0;
	let hi = commits.length - 1;
	while (lo < hi) {
		const mid = lo + Math.floor((hi - lo) / 2);
		const commit = commits[mid];
		probes.push(commit.sha);
		if (isFailing(commit)) {
			hi = mid;
		} else {
			lo = mid + 1;
		}
	}
	const last = commits[lo];
	if (!probes.includes(last.sha)) {
		probes.push(last.sha);
	}
	return {
		failing: isFailing(last) ? last : null,
		probes,
	};
}

/**
 * exact-SHA: 検査した SHA と陸揚げ候補 SHA が一致しない限り進めない。
 *
 * @param {{ requested: string, resolved: string }} input
 */
export function assertExactSha(input) {
	if (!input.requested || !input.resolved) {
		throw new Error("exact-SHA: requested and resolved are required");
	}
	if (input.requested !== input.resolved) {
		throw new Error(
			`exact-SHA mismatch: requested ${input.requested} resolved ${input.resolved}`,
		);
	}
	return input.resolved;
}

/**
 * main への書き込み。shadow では常に拒否。enforce でも明示フラグが無い限り拒否。
 * CI の prototype は allowMainWrite を渡さない。
 *
 * @param {{
 *   mode?: string,
 *   allowMainWrite?: boolean,
 *   targetRef?: string,
 * }} input
 */
export function canWriteMain(input) {
	return (
		input.mode === ENFORCE_MODE &&
		input.allowMainWrite === true &&
		input.targetRef === "main"
	);
}

/**
 * merge commit を陸揚げしない（squash か fast-forward）。
 *
 * @param {string} gitCatFile
 */
export function isMergeCommit(gitCatFile) {
	const parents = gitCatFile
		.split("\n")
		.filter((line) => line.startsWith("parent "));
	return parents.length > 1;
}

/**
 * @param {QueueCommit[]} commits
 * @param {{
 *   mode?: string,
 *   allowMainWrite?: boolean,
 *   targetRef?: string,
 *   exactSha?: string,
 *   resolvedSha?: string,
 *   batchSize?: number,
 *   isFailing?: (commit: QueueCommit) => boolean,
 *   batchFailed?: boolean,
 * }} opts
 */
export function simulateLand(commits, opts = {}) {
	const mode = opts.mode ?? SHADOW_MODE;
	const exactSha = opts.exactSha ?? "";
	const resolvedSha = opts.resolvedSha ?? exactSha;
	/** @type {string[]} */
	const notes = [];

	try {
		assertExactSha({ requested: exactSha, resolved: resolvedSha });
	} catch (error) {
		return {
			mode,
			wroteMain: false,
			wouldLand: [],
			wouldReject: commits.map((c) => c.sha),
			error: error instanceof Error ? error.message : String(error),
			probes: [],
		};
	}

	const batches = planBatches(commits, { batchSize: opts.batchSize });
	const wouldLand = [];
	const wouldReject = [];
	/** @type {string[]} */
	let probes = [];

	for (const batch of batches) {
		const batchFailed =
			opts.batchFailed === true ||
			(opts.isFailing ? batch.some((c) => opts.isFailing?.(c)) : false);
		if (!batchFailed) {
			wouldLand.push(...batch.map((c) => c.sha));
			continue;
		}
		const result = bisectFailing(batch, opts.isFailing ?? (() => true));
		probes = probes.concat(result.probes);
		for (const commit of batch) {
			if (result.failing && commit.sha === result.failing.sha) {
				wouldReject.push(commit.sha);
				notes.push(`bisect isolated ${commit.sha}`);
			} else if (
				result.failing &&
				batch.indexOf(commit) >= batch.indexOf(result.failing)
			) {
				// 失敗点以降は同じバッチでは載せない（再キューは呼び出し側）
				wouldReject.push(commit.sha);
			} else {
				wouldLand.push(commit.sha);
			}
		}
	}

	const wroteMain = canWriteMain({
		mode,
		allowMainWrite: opts.allowMainWrite,
		targetRef: opts.targetRef ?? "main",
	});

	if (wroteMain) {
		notes.push("would write main (enforce + allowMainWrite)");
	} else {
		notes.push("shadow: did not write main");
	}

	return {
		mode,
		wroteMain,
		wouldLand,
		wouldReject,
		probes,
		batchCount: batches.length,
		notes,
		exactSha: resolvedSha,
	};
}

function git(args, cwd) {
	return execFileSync("git", args, {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
	}).trim();
}

/**
 * @param {string} cwd
 * @param {string} base
 * @param {string} head
 * @returns {QueueCommit[]}
 */
export function listCommitsBetween(cwd, base, head) {
	const log = git(
		["log", "--reverse", "--format=%H%x09%s", `${base}..${head}`],
		cwd,
	);
	if (!log) {
		return [];
	}
	return log.split("\n").map((line) => {
		const tab = line.indexOf("\t");
		if (tab === -1) {
			return { sha: line, subject: "" };
		}
		return { sha: line.slice(0, tab), subject: line.slice(tab + 1) };
	});
}

function parseArgv(argv) {
	/** @type {Record<string, string>} */
	const out = { mode: SHADOW_MODE };
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg.startsWith("--") && argv[i + 1] && !argv[i + 1].startsWith("--")) {
			out[arg.slice(2)] = argv[i + 1];
			i += 1;
		} else if (arg.startsWith("--")) {
			out[arg.slice(2)] = "true";
		}
	}
	return out;
}

export function main(argv = process.argv.slice(2), cwd = process.cwd()) {
	const args = parseArgv(argv);
	const mode = args.mode === ENFORCE_MODE ? ENFORCE_MODE : SHADOW_MODE;
	const base = args.base || "origin/main";
	const head = args.head || "HEAD";
	const resolvedSha = git(["rev-parse", head], cwd);
	const requestedSha = args["exact-sha"]
		? git(["rev-parse", args["exact-sha"]], cwd)
		: resolvedSha;
	const commits = listCommitsBetween(cwd, base, head);
	const report = simulateLand(commits, {
		mode,
		exactSha: requestedSha,
		resolvedSha,
		batchSize: args["batch-size"]
			? Number(args["batch-size"])
			: DEFAULT_BATCH_SIZE,
		allowMainWrite: false,
		targetRef: "main",
	});
	const json = JSON.stringify(
		{
			...report,
			base,
			head,
			commitCount: commits.length,
			commits: commits.map((c) => c.sha),
		},
		null,
		"\t",
	);
	console.log(json);
	if (args.out) {
		writeFileSync(args.out, `${json}\n`);
	}
	if (report.wroteMain) {
		throw new Error("serializer refused: prototype wrote main");
	}
	if (report.error) {
		process.exitCode = 1;
	}
	return report;
}

function isMain() {
	const here = fileURLToPath(import.meta.url);
	const invoked = process.argv[1] ? resolve(process.argv[1]) : "";
	return here === invoked;
}

if (isMain()) {
	main();
}
