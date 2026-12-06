import { logStructuredError } from "../http-utils.ts";
import {
	isAlreadyExistsError,
	isValidPdfJob,
	pdfWorkflowId,
	type PdfJob,
} from "./pdf.ts";

export async function handlePdfQueue(
	batch: MessageBatch<PdfJob>,
	env: Env,
): Promise<void> {
	for (const message of batch.messages) {
		const job: unknown = message.body;
		if (!isValidPdfJob(job)) {
			logStructuredError("pdf_queue_invalid_job", {
				messageId: message.id,
			});
			message.ack();
			continue;
		}
		try {
			await env.PDF_WORKFLOW.create({
				id: pdfWorkflowId(job.slug, job.version),
				params: job,
			});
			message.ack();
		} catch (error) {
			if (isAlreadyExistsError(error)) {
				message.ack();
				continue;
			}
			logStructuredError("pdf_queue_workflow_create_failed", {
				messageId: message.id,
				slug: job.slug,
				version: job.version,
				error: error instanceof Error ? error.message : String(error),
			});
			message.retry();
		}
	}
}
