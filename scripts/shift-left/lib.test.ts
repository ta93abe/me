import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
	checkProseRules,
	extractPnpmInvocations,
	extractRelativeMdLinks,
	findAdrDocuments,
	findBrokenMdLinks,
	findGraphiteArtifacts,
	findReadmeAudienceViolations,
	findUnknownPnpmScripts,
	invitesGithubIssues,
	isFileRelativeHref,
	stripMarkdownCode,
} from "./lib.mjs";

describe("extractPnpmInvocations", () => {
	it("picks inline and fenced script names, not pnpm builtins", () => {
		const text = [
			"run `pnpm assist` then `pnpm lint`",
			"",
			"```bash",
			"pnpm install",
			"pnpm exec cf deploy --prebuilt",
			"pnpm test:run",
			"```",
		].join("\n");

		expect(extractPnpmInvocations(text)).toEqual([
			"assist",
			"lint",
			"test:run",
		]);
	});
});

describe("findUnknownPnpmScripts", () => {
	it("flags scripts missing from package.json", () => {
		const issues = findUnknownPnpmScripts(
			[{ path: "CONTRIBUTING.md", text: "必ず `pnpm assist` を実行" }],
			{ lint: "oxlint", format: "oxfmt" },
		);
		expect(issues).toEqual([{ file: "CONTRIBUTING.md", script: "assist" }]);
	});
});

describe("findReadmeAudienceViolations", () => {
	it("allows the public site blurb and flags Linear / agent runbook terms", () => {
		expect(
			findReadmeAudienceViolations(
				"Astro で書き、Cloudflare Workers で配信しています。",
			),
		).toEqual([]);
		expect(
			findReadmeAudienceViolations(
				"Issue は Linear。変数は PUBLIC_POSTHOG_HOST。詳細は AGENTS.md。",
			),
		).toEqual(["linear-word", "posthog-token", "agents-md"]);
	});
});

describe("invitesGithubIssues", () => {
	it("flags an invite and ignores a prohibition", () => {
		expect(
			invitesGithubIssues(
				"質問や提案がある場合は、GitHub Issues で新しい Issue を作成してください。",
			),
		).toBe(true);
		expect(
			invitesGithubIssues(
				"このリポジトリは GitHub Issues を使いません。質問は Contact へ。",
			),
		).toBe(false);
	});
});

describe("findAdrDocuments / findGraphiteArtifacts", () => {
	it("detects ADR files and Graphite config names", () => {
		expect(
			findAdrDocuments([
				"docs/ARCHITECTURE.md",
				"docs/adr/0001-top.md",
				"ADR-0003-cms.md",
			]),
		).toEqual(["docs/adr/0001-top.md", "ADR-0003-cms.md"]);
		expect(findGraphiteArtifacts(["README.md", ".graphite", ".gt"])).toEqual([
			".graphite",
			".gt",
		]);
	});
});

describe("markdown links", () => {
	it("skips fenced examples and site/http URLs", () => {
		const markdown = [
			"See [pdf](slides-pdf.md).",
			"",
			"```markdown",
			"![16:9 の枠](./frame.svg)",
			"```",
			"",
			"[Astro](https://docs.astro.build)",
			"[About](/about/)",
		].join("\n");

		expect(stripMarkdownCode(markdown)).not.toContain("frame.svg");
		expect(extractRelativeMdLinks(markdown)).toEqual(["slides-pdf.md"]);
		expect(isFileRelativeHref("slides-pdf.md")).toBe(true);
		expect(isFileRelativeHref("/about/")).toBe(false);
		expect(isFileRelativeHref("https://ta93abe.com")).toBe(false);
	});

	it("reports a missing relative target", () => {
		const root = mkdtempSync(join(tmpdir(), "shift-left-"));
		writeFileSync(join(root, "doc.md"), "See [missing](./nope.md).\n");
		const broken = findBrokenMdLinks(root, ["doc.md"], (abs) => {
			try {
				return abs.endsWith("doc.md");
			} catch {
				return false;
			}
		});
		expect(broken).toEqual([
			expect.objectContaining({ file: "doc.md", href: "./nope.md" }),
		]);
	});
});

describe("checkProseRules", () => {
	it("passes a minimal fixture that matches this repo's rules", () => {
		const root = mkdtempSync(join(tmpdir(), "shift-left-ok-"));
		writeFileSync(
			join(root, "package.json"),
			JSON.stringify({
				scripts: { lint: "oxlint", format: "oxfmt", build: "astro build" },
			}),
		);
		writeFileSync(
			join(root, "README.md"),
			"# site\n\nCloudflare Workers で配信。`pnpm lint`\n",
		);
		writeFileSync(
			join(root, "CONTRIBUTING.md"),
			"コミット前に `pnpm format`。GitHub Issues は使いません。\n",
		);
		mkdirSync(join(root, "docs"));
		writeFileSync(join(root, "docs/goals.md"), "# ゴール\n");

		expect(checkProseRules(root)).toEqual({ ok: true, findings: [] });
	});

	it("fails stale script names, README Linear, and GitHub Issue invites", () => {
		const root = mkdtempSync(join(tmpdir(), "shift-left-bad-"));
		writeFileSync(
			join(root, "package.json"),
			JSON.stringify({ scripts: { lint: "oxlint" } }),
		);
		writeFileSync(
			join(root, "README.md"),
			"セットアップは AGENTS.md。Linear で管理。`pnpm assist`\n",
		);
		writeFileSync(
			join(root, "CONTRIBUTING.md"),
			"GitHub Issues で新しい Issue を作成してください。\n",
		);

		const result = checkProseRules(root);
		expect(result.ok).toBe(false);
		expect(result.findings.join("\n")).toMatch(/assist/);
		expect(result.findings.join("\n")).toMatch(/README\.md/);
		expect(result.findings.join("\n")).toMatch(/GitHub Issues/);
	});
});
