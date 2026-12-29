import { bindings, defineConfig, exports, triggers } from "cf/config";

export default defineConfig({
	worker: {
		name: "me",
		compatibilityDate: "2026-11-17",
		compatibilityFlags: ["nodejs_compat"],
		entrypoint: "worker/index.ts",
		observability: {
			enabled: true,
			logs: {
				enabled: true,
				headSamplingRate: 1,
			},
			traces: {
				enabled: true,
				headSamplingRate: 0.05,
			},
		},
		assets: {
			htmlHandling: "force-trailing-slash",
			notFoundHandling: "404-page",
			runWorkerFirst: true,
		},
		triggers: [
			triggers.scheduled({
				schedule: "0 0 * * *",
			}),
			triggers.queue({
				maxBatchSize: 1,
				maxBatchTimeout: 1,
				maxConcurrency: 1,
				maxRetries: 5,
				name: "me-slides-pdf",
			}),
		],
		env: {
			CONTENT: bindings.r2({
				name: "me-content",
			}),
			PDF_QUEUE: bindings.queue({
				name: "me-slides-pdf",
			}),
			PDF_WORKFLOW: bindings.workflow({
				name: "me-slides-pdf",
				worker: "me",
				exportName: "PdfWorkflow",
			}),
			BROWSER: bindings.browser({}),
			ASSETS: bindings.assets(),
		},
		exports: {
			PdfWorkflow: exports.workflow({
				name: "me-slides-pdf",
			}),
		},
	},
});
