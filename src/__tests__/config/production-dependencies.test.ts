import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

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

const LOADED_BY_FRAMEWORK: Record<string, string> = {
	"react-dom":
		"@astrojs/react の peerDependency。client:* のハイドレーションが実行時に読む。package.json の dependencies から外さない。",
};

function listSourceFiles(dir: string): string[] {
	const files: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (SKIP_DIRECTORIES.has(entry.name)) {
			continue;
		}
		const fullPath = join(dir, entry.name);
		if (entry.isDirectory()) {
			files.push(...listSourceFiles(fullPath));
			continue;
		}
		if (/\.(?:ts|tsx|astro|mjs|cjs|js|css|mdx)$/.test(entry.name)) {
			files.push(fullPath);
		}
	}
	return files;
}

function packageReferenced(name: string, sources: readonly string[]): boolean {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const specifier = new RegExp(
		String.raw`(?:from|import\s*\(|import|require\s*\()\s*["']${escaped}(?:["'/])|@(?:import|plugin)\s+["']${escaped}(?:["'/])|url\(\s*["']${escaped}/`,
	);
	return sources.some((file) => specifier.test(readFileSync(file, "utf8")));
}

describe("production dependencies", () => {
	it("are imported from source, or named as a framework peer", () => {
		const packageJson = JSON.parse(
			readFileSync(join(root, "package.json"), "utf8"),
		) as {
			dependencies?: Record<string, string>;
		};
		const sources = listSourceFiles(root);
		const unused: string[] = [];
		for (const name of Object.keys(packageJson.dependencies ?? {})) {
			if (name in LOADED_BY_FRAMEWORK) {
				continue;
			}
			if (!packageReferenced(name, sources)) {
				unused.push(name);
			}
		}
		expect(
			unused,
			unused
				.map(
					(name) =>
						`${name} は package.json の dependencies にあるが、src/ worker/ scripts/ astro.config.mjs などから import されていない。使うなら import を書き、使わないなら pnpm remove ${name} で外す。`,
				)
				.join("\n"),
		).toEqual([]);
	});

	it("keeps framework peers that source does not import", () => {
		const packageJson = JSON.parse(
			readFileSync(join(root, "package.json"), "utf8"),
		) as {
			dependencies?: Record<string, string>;
		};
		for (const name of Object.keys(LOADED_BY_FRAMEWORK)) {
			expect(
				packageJson.dependencies,
				LOADED_BY_FRAMEWORK[name],
			).toHaveProperty(name);
		}
	});
});
