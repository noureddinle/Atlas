import type { ChatResponse, ProcessChatRunPayload } from "@software/contract";
import type { DatabaseClient } from "@software/db";
import { claimChatRun, completeChatRun, hasChatRunLease, recordChatRunFailure } from "@software/db";
import type {
  ChatClient,
  ChatGrants,
  ChatProgressStore,
  ChatRunEncryption,
  Logger,
} from "@software/infra";
import { noopLogger, PermanentJobError } from "@software/infra";
import { AppError } from "@software/shared";
import { authorizeChatRun } from "./access.js";
import { type ChatProgressPublisher, createChatProgressPublisher } from "./progress.js";

class LostChatRunLeaseError extends Error {}

export interface ChatServiceOptions {
  db: DatabaseClient;
  client: Pick<ChatClient, "streamChat">;
  grants: Pick<ChatGrants, "issue">;
  encryption: ChatRunEncryption;
  progress?: Pick<ChatProgressStore, "write" | "remove">;
  logger?: Pick<Logger, "warn">;
}

export function createChatProcessor({
  db,
  client,
  grants,
  encryption,
  progress,
  logger = noopLogger,
}: ChatServiceOptions) {
  async function process(payload: ProcessChatRunPayload, signal: AbortSignal) {
    signal.throwIfAborted();

    const target = {
      merchant_id: payload.merchantId,
      mode: payload.mode,
      chat_run_id: payload.chatRunId,
    };
    const run = await claimChatRun(db, target);

    if (!run) return "skipped";
    if (!run.lease_token) {
      throw new Error("Chat run claim has no lease.");
    }

    const lease = { ...target, lease_token: run.lease_token };
    const binding = {
      merchantId: run.merchant_id,
      mode: run.mode,
      chatRunId: run.id,
      userId: run.user_id,
      sessionId: run.session_id,
    };

    let publisher: ChatProgressPublisher | undefined;

    try {
      signal.throwIfAborted();
      await authorizeChatRun(db, run);

      if (progress) {
        publisher = createChatProgressPublisher({
          store: progress,
          target: { ...binding, attempt: run.attempts },
          signal,
          logger,
          async beforeWrite() {
            signal.throwIfAborted();
            await authorizeChatRun(db, run);
            signal.throwIfAborted();

            if (!(await hasChatRunLease(db, lease))) {
              throw new LostChatRunLeaseError("Chat run lease is no longer current.");
            }
          },
        });

        await publisher.flush();
      }

      const input = await encryption.decryptRequest(binding, run.request_encrypted);
      signal.throwIfAborted();

      const toolToken = grants.issue(
        {
          userId: run.user_id,
          sessionId: run.session_id,
          merchantId: run.merchant_id,
          mode: run.mode,
        },
        "chat",
      );

      let result: ChatResponse | undefined;

      for await (const event of client.streamChat(
        {
          userId: run.user_id,
          merchantId: run.merchant_id,
          mode: run.mode,
          toolToken,
        },
        input,
        { workload: "background", signal },
      )) {
        signal.throwIfAborted();

        if (event.type === "chat.reply.delta") {
          await publisher?.append(event.data.text);
        } else if (event.type === "chat.reply.complete") {
          result = event.data;
          break;
        }
      }

      if (!result) {
        throw new AppError("service_unavailable", "Chat service is temporarily unavailable.");
      }

      await publisher?.flush();
      signal.throwIfAborted();

      await authorizeChatRun(db, run);
      const encrypted = await encryption.encryptResult(binding, result);
      signal.throwIfAborted();

      return (await completeChatRun(db, {
        ...lease,
        result_encrypted: encrypted,
      }))
        ? "succeeded"
        : "skipped";
    } catch (error) {
      if (error instanceof LostChatRunLeaseError) {
        signal.throwIfAborted();
        return "skipped";
      }

      const denied =
        error instanceof AppError &&
        ["unauthorized", "forbidden", "not_found"].includes(error.code);

      const failureCode = denied
        ? "access_denied"
        : error instanceof AppError && error.code === "service_unavailable"
          ? "chat_unavailable"
          : "internal_error";

      let state: string | undefined;

      try {
        state = await recordChatRunFailure(db, {
          ...lease,
          failure_code: failureCode,
          retry: !denied,
        });
      } catch {
        throw new Error("Could not record chat run outcome.");
      }

      if (state === "failed") {
        throw new PermanentJobError("Chat run failed.");
      }
      if (state === "queued") {
        throw new Error("Chat run will be retried.");
      }

      signal.throwIfAborted();
      return "skipped";
    } finally {
      await publisher?.clear();
    }
  }

  return { process };
}
