import type {
  AssistantChatResponse,
  ProcessAssistantJobPayload,
} from "@software/contract";
import type { DatabaseClient } from "@software/db";
import {
  claimAssistantJob,
  completeAssistantJob,
  hasAssistantJobLease,
  recordAssistantJobFailure,
} from "@software/db";
import type {
  AssistantClient,
  AssistantGrants,
  AssistantJobEncryption,
  AssistantProgressStore,
  Logger,
} from "@software/infra";
import { noopLogger, PermanentJobError } from "@software/infra";
import { AppError } from "@software/shared";
import { authorizeAssistantJob } from "./access.js";
import {
  type AssistantProgressPublisher,
  createAssistantProgressPublisher,
} from "./progress.js";

class LostAssistantJobLeaseError extends Error {}

export interface AssistantServiceOptions {
  db: DatabaseClient;
  client: Pick<AssistantClient, "streamChat">;
  grants: Pick<AssistantGrants, "issue">;
  encryption: AssistantJobEncryption;
  progress?: Pick<AssistantProgressStore, "write" | "remove">;
  logger?: Pick<Logger, "warn">;
}

export function createAssistantProcessor({
  db,
  client,
  grants,
  encryption,
  progress,
  logger = noopLogger,
}: AssistantServiceOptions) {
  async function process(
    payload: ProcessAssistantJobPayload,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();

    const target = {
      merchant_id: payload.merchantId,
      mode: payload.mode,
      assistant_job_id: payload.assistantJobId,
    };
    const job = await claimAssistantJob(db, target);

    if (!job) return "skipped";
    if (!job.lease_token) {
      throw new Error("Assistant job claim has no lease.");
    }

    const lease = { ...target, lease_token: job.lease_token };
    const binding = {
      merchantId: job.merchant_id,
      mode: job.mode,
      assistantJobId: job.id,
      userId: job.user_id,
      sessionId: job.session_id,
    };

    let publisher: AssistantProgressPublisher | undefined;

    try {
      signal.throwIfAborted();
      await authorizeAssistantJob(db, job);

      if (progress) {
        publisher = createAssistantProgressPublisher({
          store: progress,
          target: { ...binding, attempt: job.attempts },
          signal,
          logger,
          async beforeWrite() {
            signal.throwIfAborted();
            await authorizeAssistantJob(db, job);
            signal.throwIfAborted();

            if (!(await hasAssistantJobLease(db, lease))) {
              throw new LostAssistantJobLeaseError(
                "Assistant job lease is no longer current.",
              );
            }
          },
        });

        await publisher.flush();
      }

      const input = await encryption.decryptRequest(
        binding,
        job.request_encrypted,
      );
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

      let result: AssistantChatResponse | undefined;

      for await (const event of client.streamChat(
        {
          userId: job.user_id,
          merchantId: job.merchant_id,
          mode: job.mode,
          toolToken,
        },
        input,
        { workload: "background", signal },
      )) {
        signal.throwIfAborted();

        if (event.type === "assistant.reply.delta") {
          await publisher?.append(event.data.text);
        } else if (event.type === "assistant.reply.complete") {
          result = event.data;
          break;
        }
      }

      if (!result) {
        throw new AppError(
          "service_unavailable",
          "Assistant service is temporarily unavailable.",
        );
      }

      await publisher?.flush();
      signal.throwIfAborted();

      await authorizeAssistantJob(db, job);
      const encrypted = await encryption.encryptResult(binding, result);
      signal.throwIfAborted();

      return (await completeAssistantJob(db, {
        ...lease,
        result_encrypted: encrypted,
      }))
        ? "succeeded"
        : "skipped";
    } catch (error) {
      if (error instanceof LostAssistantJobLeaseError) {
        signal.throwIfAborted();
        return "skipped";
      }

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

      if (state === "failed") {
        throw new PermanentJobError("Assistant job failed.");
      }
      if (state === "queued") {
        throw new Error("Assistant job will be retried.");
      }

      signal.throwIfAborted();
      return "skipped";
    } finally {
      await publisher?.clear();
    }
  }

  return { process };
}