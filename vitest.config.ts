import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.resolve(rootDir, "src");

const COMMON_EXCLUDE = ["node_modules/", "dist/", ".astro/", "tests/**"];
const DOM_TESTS = [
	"src/__tests__/scripts/**/*.test.ts",
	"src/__tests__/slides/presenter-content.test.ts",
];

export default defineConfig({
	resolve: {
		alias: {
			"@": srcDir,
			"cloudflare:workers": path.resolve(
				rootDir,
				"worker/__tests__/cloudflare-workers-stub.ts",
			),
		},
	},
	test: {
		globals: true,
		projects: [
			{
				extends: true,
				test: {
					name: "node",
					environment: "node",
					include: ["**/*.test.ts", "**/*.spec.ts"],
					exclude: [...COMMON_EXCLUDE, ...DOM_TESTS],
				},
			},
			{
				extends: true,
				test: {
					name: "dom",
					environment: "happy-dom",
					include: DOM_TESTS,
					exclude: COMMON_EXCLUDE,
				},
			},
		],
		coverage: {
			provider: "v8",
			reporter: ["text", "json", "html"],
			exclude: [
				"node_modules/",
				"dist/",
				".astro/",
				"**/*.config.*",
				"**/*.d.ts",
			],
		},
	},
});
