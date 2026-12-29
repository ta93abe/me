import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const srcDir = join(root, "src");

function readRepo(relativePath: string): string {
	return readFileSync(join(root, relativePath), "utf8");
}

function readSrc(relativePath: string): string {
	return readFileSync(join(srcDir, relativePath), "utf8");
}

function listFilesByExt(dir: string, ext: string): string[] {
	const results: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const fullPath = join(dir, entry.name);
		if (entry.isDirectory()) {
			results.push(...listFilesByExt(fullPath, ext));
		} else if (entry.name.endsWith(ext)) {
			results.push(relative(srcDir, fullPath).replaceAll("\\", "/"));
		}
	}
	return results.toSorted();
}

describe("runtime inline styles (TA-1483)", () => {
	it("does not let React islands inject <style> at hydration", () => {
		expect(readSrc("components/MobileNav.astro")).not.toMatch(/<style[\s>]/);
		expect(readSrc("components/NotFoundPlayground.tsx")).not.toMatch(
			/<style[\s>]/,
		);
		expect(readSrc("components/Header.astro")).toMatch(
			/styles\/mobile-nav\.css/,
		);
		expect(readSrc("components/NotFoundPlaygroundIsland.astro")).toMatch(
			/styles\/not-found-playground\.css/,
		);
	});

	it("does not add style-src-elem 'unsafe-inline'", () => {
		const config = readRepo("astro.config.mjs");
		expect(config).toMatch(/resource: "'unsafe-inline'", kind: "attribute"/);
		expect(config).not.toMatch(/resource: "'unsafe-inline'", kind: "element"/);
		expect(config).not.toMatch(/style-src-elem[^;]*unsafe-inline/);
	});

	it("inlines project stylesheets except webfont @font-face (TA-2674)", () => {
		expect(readRepo("astro.config.mjs")).toMatch(
			/inlineStylesheets:\s*"always"/,
		);
		expect(readSrc("layouts/Layout.astro")).toMatch(/fonts\.css\?url/);
		expect(readSrc("layouts/Layout.astro")).not.toMatch(
			/import\s+"\.\.\/styles\/fonts\.css"/,
		);
		expect(readSrc("layouts/SlideDeck.astro")).toMatch(/fonts\.css\?url/);
		expect(readSrc("layouts/SlideDeck.astro")).not.toMatch(
			/import\s+"@\/slides\/design-system\/fonts\.css"/,
		);
	});
});

describe("hash-based CSP inline guards (#124 / #325)", () => {
	it("forbids <script is:inline> across all src/**/*.astro files", () => {
		const offenders: string[] = [];
		for (const file of listFilesByExt(srcDir, ".astro")) {
			const source = readSrc(file);
			if (/<script\b[^>]*\bis:inline\b/i.test(source)) {
				offenders.push(`src/${file}`);
			}
		}
		expect(
			offenders,
			"Astro のハッシュベース CSP は <script is:inline> をハッシュ対象に含めないため、bundled <script> を使ってください",
		).toEqual([]);
	});

	it("forbids <style is:inline> across all src/**/*.astro files", () => {
		const offenders: string[] = [];
		for (const file of listFilesByExt(srcDir, ".astro")) {
			const source = readSrc(file);
			const matches = [
				...source.matchAll(
					/<style\b[^>]*\bis:inline\b[^>]*>[\s\S]*?<\/style>/gi,
				),
			];
			for (const match of matches) {
				offenders.push(`src/${file}: ${match[0].slice(0, 80)}`);
			}
		}
		expect(
			offenders,
			"Astro のハッシュベース CSP は <style is:inline> をハッシュ対象に含めないため、静的 CSS ('self') へ移してください",
		).toEqual([]);
	});

	it("forbids <style> tags inside all React (.tsx) components", () => {
		const offenders: string[] = [];
		for (const file of listFilesByExt(srcDir, ".tsx")) {
			const source = readSrc(file);
			if (/<style[\s>]/i.test(source)) {
				offenders.push(`src/${file}`);
			}
		}
		expect(
			offenders,
			"React island の <style> 実行時注入は style-src-elem にブロックされるため、静的 CSS へ移してください",
		).toEqual([]);
	});
});
