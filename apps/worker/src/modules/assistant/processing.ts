import type { ProcessAssistantJobPayload } from "@software/contract";
import type { DatabaseClient } from "@software/db";
import { claimAssistantJob, completeAssistantJob, recordAssistantJobFailure } from "@software/db";
import type { AssistantClient, AssistantGrants, AssistantJobEncryption } from "@software/infra";
import { PermanentJobError } from "@software/infra";
import { AppError } from "@software/shared";
import { authorizeAssistantJob } from "./access.js";

export interface AssistantServiceOptions {
  db: DatabaseClient;
  client: Pick<AssistantClient, "chat">;
  grants: Pick<AssistantGrants, "issue">;
  encryption: AssistantJobEncryption;
}

export function createAssistantProcessor({
  db,
  client,
  grants,
  encryption,
}: AssistantServiceOptions) {
  async function process(payload: ProcessAssistantJobPayload, signal: AbortSignal) {
    signal.throwIfAborted();
    const target = {
      merchant_id: payload.merchantId,
      mode: payload.mode,
      assistant_job_id: payload.assistantJobId,
    };
    const job = await claimAssistantJob(db, target);
    if (!job) return "skipped";
    if (!job.lease_token) throw new Error("Assistant job claim has no lease.");
    const lease = { ...target, lease_token: job.lease_token };
    const binding = {
      merchantId: job.merchant_id,
      mode: job.mode,
      assistantJobId: job.id,
      userId: job.user_id,
      sessionId: job.session_id,
    };

    try {
      signal.throwIfAborted();
      await authorizeAssistantJob(db, job);
      const input = await encryption.decryptRequest(binding, job.request_encrypted);
      signal.throwIfAborted();
      const toolToken = grants.issue(
        {
          userId: job.user_id,
          sessionId: job.session_id,
          merchantId: job.merchant_id,
          mode: job.mode,
        },
        "chat",
      );
      const result = await client.chat(
        { userId: job.user_id, merchantId: job.merchant_id, mode: job.mode, toolToken },
        input,
        signal,
      );
      signal.throwIfAborted();
      // A user can lose access during inference. Do not publish that answer.
      await authorizeAssistantJob(db, job);
      const encrypted = await encryption.encryptResult(binding, result);
      signal.throwIfAborted();
      return (await completeAssistantJob(db, { ...lease, result_encrypted: encrypted }))
        ? "succeeded"
        : "skipped";
    } catch (error) {
      const denied =
        error instanceof AppError &&
        ["unauthorized", "forbidden", "not_found"].includes(error.code);
      const failureCode = denied
        ? "access_denied"
        : error instanceof AppError && error.code === "service_unavailable"
          ? "assistant_unavailable"
          : "internal_error";
      let state: string | undefined;
      try {
        state = await recordAssistantJobFailure(db, {
          ...lease,
          failure_code: failureCode,
          retry: !denied,
        });
      } catch {
        throw new Error("Could not record assistant job outcome.");
      }
      if (state === "failed") throw new PermanentJobError("Assistant job failed.");
      if (state === "queued") throw new Error("Assistant job will be retried.");
      signal.throwIfAborted();
      return "skipped";
    }
  }

  return { process };
}
