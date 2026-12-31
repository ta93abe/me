import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
	MAX_SKILL_LINES,
	checkJudgmentSkills,
	parseSkillFrontmatter,
} from "./skills-check.mjs";

describe("parseSkillFrontmatter", () => {
	it("reads name and description", () => {
		expect(
			parseSkillFrontmatter(
				"---\nname: review-bar\ndescription: 合格線\n---\n\n# x\n",
			),
		).toEqual({ name: "review-bar", description: "合格線" });
	});
});

describe("checkJudgmentSkills", () => {
	it("requires the four judgment skills, frontmatter, line budget, and AGENTS.md pointers", () => {
		const root = mkdtempSync(join(tmpdir(), "skills-ok-"));
		writeFileSync(
			join(root, "AGENTS.md"),
			[
				".agents/skills/design-principles/SKILL.md",
				".agents/skills/project-goals/SKILL.md",
				".agents/skills/review-bar/SKILL.md",
				".agents/skills/skill-eval/SKILL.md",
			].join("\n"),
		);
		for (const name of [
			"design-principles",
			"project-goals",
			"review-bar",
			"skill-eval",
		]) {
			mkdirSync(join(root, ".agents/skills", name), { recursive: true });
			writeFileSync(
				join(root, ".agents/skills", name, "SKILL.md"),
				`---\nname: ${name}\ndescription: ${name} を毎回読む\n---\n\n# ${name}\n`,
			);
		}

		expect(checkJudgmentSkills(root)).toEqual({ ok: true, findings: [] });
	});

	it("flags a long skill without frontmatter", () => {
		const root = mkdtempSync(join(tmpdir(), "skills-bad-"));
		writeFileSync(join(root, "AGENTS.md"), "no pointers\n");
		mkdirSync(join(root, ".agents/skills/review-bar"), { recursive: true });
		writeFileSync(
			join(root, ".agents/skills/review-bar/SKILL.md"),
			`${"x\n".repeat(MAX_SKILL_LINES + 1)}`,
		);

		const result = checkJudgmentSkills(root);
		expect(result.ok).toBe(false);
		expect(result.findings.join("\n")).toMatch(/design-principles/);
		expect(result.findings.join("\n")).toMatch(/frontmatter/);
		expect(result.findings.join("\n")).toMatch(/上限/);
	});
});
