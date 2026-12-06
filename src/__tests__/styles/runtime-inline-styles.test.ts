import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { PAPER_SHADER_STYLE } from "@/styles/paper-shader-style";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const srcDir = join(root, "src");

const PAPER_SHADER_STYLE_HASH =
	"sha256-bcX2M6hOeEgeI9Ttj3KtXWZuoRsKenyQAlXswSnLakA=";

const ALLOWED_INLINE_STYLE_TAG = "<style is:inline data-paper-shader></style>";
const ALLOWED_INLINE_STYLE_FILE = "components/landing/HomeHero.astro";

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

function libraryPaperShaderStyle(): string {
	const mount = readRepo(
		"node_modules/@paper-design/shaders/dist/shader-mount.js",
	);
	const css = mount.match(/const defaultStyle = `([\s\S]*?)`;/)?.[1];
	if (!css) {
		throw new Error("Paper Shaders defaultStyle was not found");
	}
	return css;
}

describe("runtime inline styles (TA-1483)", () => {
	it("keeps the pre-placed Paper Shader CSS identical to the library", () => {
		const cssFile = readSrc("styles/paper-shader.css");
		expect(PAPER_SHADER_STYLE).toBe(libraryPaperShaderStyle());
		expect(cssFile).toMatch(/@layer paper-shaders/);
		expect(cssFile).toMatch(/:where\(\[data-paper-shader\]\)/);
		expect(cssFile).toMatch(/&\s*canvas/);
		expect(
			`sha256-${createHash("sha256").update(PAPER_SHADER_STYLE, "utf8").digest("base64")}`,
		).toBe(PAPER_SHADER_STYLE_HASH);
		expect(readRepo("astro.config.mjs")).toContain(PAPER_SHADER_STYLE_HASH);
	});

	it("pre-places style[data-paper-shader] so ShaderMount skips injection", () => {
		const hero = readSrc("components/landing/HomeHero.astro");
		expect(hero).toMatch(/<style is:inline data-paper-shader><\/style>/);
		expect(hero).toMatch(/styles\/paper-shader\.css/);
	});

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

	it("forbids <style is:inline> except the empty Paper Shader marker", () => {
		const offenders: string[] = [];
		for (const file of listFilesByExt(srcDir, ".astro")) {
			const source = readSrc(file);
			const matches = [
				...source.matchAll(
					/<style\b[^>]*\bis:inline\b[^>]*>[\s\S]*?<\/style>/gi,
				),
			];
			for (const match of matches) {
				if (
					file === ALLOWED_INLINE_STYLE_FILE &&
					match[0] === ALLOWED_INLINE_STYLE_TAG
				) {
					continue;
				}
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
