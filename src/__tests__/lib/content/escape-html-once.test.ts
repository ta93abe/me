import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

const SCAN_ROOTS = ["src", "worker"];

const DEFINITION =
	/(?:function\s+escapeHtml\b|(?:const|let|var)\s+escapeHtml\s*=)/;

function listTypeScript(dir: string): string[] {
	const files: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const fullPath = join(dir, entry.name);
		if (entry.isDirectory()) {
			files.push(...listTypeScript(fullPath));
			continue;
		}
		if (/\.(?:ts|tsx|mjs|js)$/.test(entry.name)) {
			files.push(fullPath);
		}
	}
	return files;
}

describe("escapeHtml", () => {
	it("is defined once, in embed-utils", () => {
		const definitions: string[] = [];
		for (const scanRoot of SCAN_ROOTS) {
			for (const file of listTypeScript(join(root, scanRoot))) {
				const source = readFileSync(file, "utf8");
				if (DEFINITION.test(source)) {
					definitions.push(relative(root, file).replaceAll("\\", "/"));
				}
			}
		}
		expect(
			definitions,
			'escapeHtml は src/lib/content/embed-utils.ts に1つだけ定義する。コピーせず import { escapeHtml } from "@/lib/content/embed-utils" する。',
		).toEqual(["src/lib/content/embed-utils.ts"]);
	});
});
