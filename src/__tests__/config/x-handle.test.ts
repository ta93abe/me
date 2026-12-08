import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { SITE, SLIDE_TWITTER_TOKEN, xProfileUrl } from "@/config/site";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

const SKIP_DIRECTORIES = new Set([
	"node_modules",
	"dist",
	".astro",
	"coverage",
	".git",
	"playwright-report",
	"test-results",
	".wrangler",
	"agent-ready-results",
]);

const HANDLE_SOURCES = new Set([
	"src/config/site.ts",
	"src/content/links/x.mdx",
	"design.pen",
]);

function listFiles(dir: string): string[] {
	const files: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (SKIP_DIRECTORIES.has(entry.name)) {
			continue;
		}
		const fullPath = join(dir, entry.name);
		if (entry.isDirectory()) {
			files.push(...listFiles(fullPath));
			continue;
		}
		if (
			/\.(?:ts|tsx|astro|mjs|cjs|js|css|md|mdx|json|yml|yaml)$/.test(entry.name)
		) {
			files.push(fullPath);
		}
	}
	return files;
}

describe("X handle", () => {
	it("derives the profile URL from SITE.twitter", () => {
		expect(SITE.twitter.startsWith("@")).toBe(true);
		expect(xProfileUrl()).toBe(`https://x.com/${SITE.twitter.slice(1)}`);
		expect(SLIDE_TWITTER_TOKEN).toBe("%%site.twitter%%");
	});

	it("keeps the published X link and the design file on SITE.twitter", () => {
		const link = readFileSync(join(root, "src/content/links/x.mdx"), "utf8");
		expect(link).toContain(`url: "${xProfileUrl()}"`);
		const pen = readFileSync(join(root, "design.pen"), "utf8");
		expect(pen).toContain(SITE.twitter);
		expect(pen.split(SITE.twitter).join("")).not.toContain(xProfileUrl());
	});

	it("does not hardcode the handle outside its sources", () => {
		const needles = [SITE.twitter, xProfileUrl()];
		const offenders: string[] = [];
		for (const file of listFiles(root)) {
			const rel = relative(root, file).replaceAll("\\", "/");
			if (HANDLE_SOURCES.has(rel)) {
				continue;
			}
			const source = readFileSync(file, "utf8");
			if (needles.some((needle) => source.includes(needle))) {
				offenders.push(rel);
			}
		}
		expect(
			offenders,
			`X のハンドルは src/config/site.ts の SITE.twitter と xProfileUrl() だけに書く。ページはそれを参照し、スライド本文は ${SLIDE_TWITTER_TOKEN} と書く。`,
		).toEqual([]);
	});
});
