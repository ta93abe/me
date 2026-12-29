import {
	WorkflowEntrypoint,
	type WorkflowEvent,
	type WorkflowStep,
} from "cloudflare:workers";

import { cancelBody } from "../http-utils.ts";
import {
	isPdfBytes,
	isValidPdfJob,
	PDF_QUICK_ACTION,
	pdfObjectKey,
	pdfPublicUrl,
	pdfStagingKey,
	printDeckUrl,
	purgePdfCache,
	type PdfJob,
} from "./pdf.ts";

export class PdfWorkflow extends WorkflowEntrypoint<Env, PdfJob> {
	async run(
		event: WorkflowEvent<PdfJob>,
		step: WorkflowStep,
	): Promise<{ ok: true; key: string }> {
		if (!isValidPdfJob(event.payload)) {
			throw new Error("Invalid PDF workflow payload");
		}
		const { slug, origin, version } = event.payload;
		const key = pdfObjectKey(slug);
		const stagingKey = pdfStagingKey(slug, version);

		await step.do(
			"render-pdf",
			{
				retries: {
					limit: 5,
					delay: "10 seconds",
					backoff: "exponential",
				},
				timeout: "2 minutes",
			},
			async () => {
				const response = await this.env.BROWSER.quickAction("pdf", {
					...PDF_QUICK_ACTION,
					url: printDeckUrl(origin, slug),
				});
				if (!response.ok) {
					await cancelBody(response);
					throw new Error(`Browser Run pdf failed: ${response.status}`);
				}
				const bytes = await response.arrayBuffer();
				if (!isPdfBytes(bytes)) {
					throw new Error("Browser Run returned non-PDF payload");
				}
				await this.env.CONTENT.put(stagingKey, bytes, {
					httpMetadata: { contentType: "application/pdf" },
					customMetadata: { version, slug },
				});
				return { stagingKey };
			},
		);

		await step.do("put-r2", async () => {
			const object = await this.env.CONTENT.get(stagingKey);
			if (!object) {
				throw new Error(`staging pdf missing: ${stagingKey}`);
			}
			await this.env.CONTENT.put(key, object.body, {
				httpMetadata: { contentType: "application/pdf" },
				customMetadata: { version, slug },
			});
			await this.env.CONTENT.delete(stagingKey);
			return { key };
		});

		await step.do("purge-cache", async () => {
			await purgePdfCache(pdfPublicUrl(origin, slug));
		});

		return { ok: true, key };
	}
}
