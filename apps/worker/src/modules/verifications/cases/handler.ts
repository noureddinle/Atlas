import type { ProcessVerificationCasePayload } from "@software/contract";
import { type DatabaseClient, listVerificationRecovery } from "@software/db";
import { VerificationProviderError } from "@software/gateways";
import { type JobHandler, type JobQueue, processVerificationCaseJob } from "@software/infra";
import type { createVerificationCasesProcessor } from "./processing.js";

export function createVerificationCasesHandler(
  processor: ReturnType<typeof createVerificationCasesProcessor>,
): JobHandler<ProcessVerificationCasePayload> {
  return async (payload, context) => {
    const started = Date.now();
    let status: string;
    try {
      status = await processor.process(payload, context.signal);
    } catch (error) {
      if (error instanceof VerificationProviderError)
        context.logger.warn(
          {
            verificationId: payload.verificationId,
            code: error.code,
            ...(error.httpStatus ? { httpStatus: error.httpStatus } : {}),
          },
          "Verification provider operation requires retry or configuration review",
        );
      throw error;
    }
    context.logger.info(
      { verificationId: payload.verificationId, status, latencyMs: Date.now() - started },
      "Verification case processed",
    );
  };
}
export function createVerificationCasesRecoveryHandler(
  db: DatabaseClient,
  queue: Pick<JobQueue, "send">,
): JobHandler<{ version: 1 }> {
  return async (_payload, context) => {
    const { cases, events } = await listVerificationRecovery(db);
    for (const c of cases) {
      context.signal.throwIfAborted();
      const id = await queue.send(processVerificationCaseJob, {
        version: 1,
        merchantId: c.merchant_id,
        verificationId: c.id,
        operation:
          c.link_request_id && c.link_request_id !== c.link_completed_request_id
            ? "renew"
            : c.submitted_at
              ? "sync"
              : "dispatch",
        ...(c.link_request_id && c.link_request_id !== c.link_completed_request_id
          ? { linkRequestId: c.link_request_id }
          : {}),
      });
      if (!id) throw new Error("Verification recovery enqueue failed");
    }
    for (const e of events) {
      context.signal.throwIfAborted();
      const id = await queue.send(processVerificationCaseJob, {
        version: 1,
        merchantId: e.merchant_id,
        verificationId: e.verification_id,
        operation: "sync",
        webhookEventId: e.id,
      });
      if (!id) throw new Error("Verification webhook recovery enqueue failed");
    }
  };
}
