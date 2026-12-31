#!/usr/bin/env node
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** 判断スキル。vendor 同期ディレクトリは見ない。 */
export const REQUIRED_SKILLS = [
	"design-principles",
	"project-goals",
	"review-bar",
	"skill-eval",
];

/** 毎回読む短さ。超えたら機械ルールか docs に移す。 */
export const MAX_SKILL_LINES = 80;

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;

/**
 * @param {string} markdown
 * @returns {{ name: string | null, description: string | null }}
 */
export function parseSkillFrontmatter(markdown) {
	const match = FRONTMATTER.exec(markdown);
	if (!match) {
		return { name: null, description: null };
	}
	const block = match[1];
	const name = /(?:^|\n)name:\s*(.+)/.exec(block)?.[1]?.trim() ?? null;
	const description =
		/(?:^|\n)description:\s*(.+)/.exec(block)?.[1]?.trim() ?? null;
	return { name, description };
}

/**
 * 検査対象は REQUIRED_SKILLS だけ。vendor 同期（e2e 等）は見ない。
 *
 * @param {string} root
 * @returns {string[]}
 */
export function listJudgmentSkillDirs(root) {
	return REQUIRED_SKILLS.filter((name) => {
		try {
			return statSync(join(root, ".agents/skills", name, "SKILL.md")).isFile();
		} catch {
			return false;
		}
	});
}

/**
 * @param {string} root
 * @returns {{ ok: boolean, findings: string[] }}
 */
export function checkJudgmentSkills(root) {
	const findings = [];
	const dirs = listJudgmentSkillDirs(root);
	const present = new Set(dirs);

	for (const name of REQUIRED_SKILLS) {
		if (!present.has(name)) {
			findings.push(`.agents/skills/${name}/SKILL.md が無い`);
		}
	}

	let agents = "";
	try {
		agents = readFileSync(join(root, "AGENTS.md"), "utf8");
	} catch {
		findings.push("AGENTS.md が無い");
	}

	for (const name of dirs) {
		const rel = `.agents/skills/${name}/SKILL.md`;
		const text = readFileSync(join(root, rel), "utf8");
		const lines = text.replace(/\r\n/g, "\n").split("\n");
		if (lines.length > MAX_SKILL_LINES) {
			findings.push(
				`${rel}: ${lines.length} 行（上限 ${MAX_SKILL_LINES}。判断だけ残し、手続きは型/テストへ）`,
			);
		}
		const { name: fmName, description } = parseSkillFrontmatter(text);
		if (!fmName || !description) {
			findings.push(`${rel}: YAML frontmatter に name と description が要る`);
		} else if (fmName !== name) {
			findings.push(
				`${rel}: frontmatter name "${fmName}" がディレクトリと違う`,
			);
		}
		if (REQUIRED_SKILLS.includes(name) && agents && !agents.includes(rel)) {
			findings.push(`AGENTS.md: ${rel} を指していない`);
		}
	}

	return { ok: findings.length === 0, findings };
}

function isMain() {
	const here = fileURLToPath(import.meta.url);
	const invoked = process.argv[1] ? resolve(process.argv[1]) : "";
	return here === invoked;
}

function main() {
	const here = dirname(fileURLToPath(import.meta.url));
	const root = resolve(here, "../..");
	const { ok, findings } = checkJudgmentSkills(root);
	if (ok) {
		console.log("judgment skills: ok");
		process.exit(0);
	}
	console.error("judgment skills: failed");
	for (const finding of findings) {
		console.error(`- ${finding}`);
	}
	process.exit(1);
}

if (isMain()) {
	main();
}
