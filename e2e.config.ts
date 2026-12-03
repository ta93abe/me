import { web } from "@e2e-dev/web";
import type { E2EConfig } from "e2e";

export default {
	tests: "tests/**/*.e2e.ts",
	targets: [
		{
			name: "chromium",
			engine: web(),
			app: {
				url: "http://127.0.0.1:4322",
				command: {
					executable: "pnpm",
					args: [
						"exec",
						"astro",
						"preview",
						"--host",
						"127.0.0.1",
						"--port",
						"4322",
					],
					startupTimeout: 120_000,
					log: ".e2e/logs/app.log",
				},
			},
		},
	],
} satisfies E2EConfig;
