import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { SITE, SLIDE_TWITTER_TOKEN, xProfileUrl } from "@/config/site";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

const HANDLE_SOURCES = new Set([
	"src/config/site.ts",
	"src/content/links/x.mdx",
]);

function publishedFiles(): string[] {
	return ["src", "worker"].flatMap((dir) => listFiles(join(root, dir)));
}

function listFiles(dir: string): string[] {
	const files: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === "__tests__") {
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
		expect(SITE.twitter).toBe("@ta93abe");
		expect(xProfileUrl()).toBe("https://x.com/ta93abe");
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
		for (const file of publishedFiles()) {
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

	it("rejects the retired underscore spelling in published sources", () => {
		const retired = ["@ta93abe_", "https://x.com/ta93abe_"];
		const offenders: string[] = [];
		const files = [...publishedFiles(), join(root, "design.pen")];
		for (const file of files) {
			const rel = relative(root, file).replaceAll("\\", "/");
			const source = readFileSync(file, "utf8");
			if (retired.some((needle) => source.includes(needle))) {
				offenders.push(rel);
			}
		}
		expect(
			offenders,
			"旧 X ハンドル @ta93abe_ と https://x.com/ta93abe_ は残さない。SITE.twitter は @ta93abe。",
		).toEqual([]);
	});
});
