import type { ChatRunStreamEvent } from "@software/contract";
import {
  ChatRunProgressEventSchema,
  ChatRunSnapshotEventSchema,
  ChatRunStreamEventSchema,
} from "@software/contract";
import { type ResourceChangeSource, type ResourceChangeSubscription, sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { ChatReadService } from "./reads.js";

const QUEUED_POLL_INTERVAL_MS = 2_000;
const RUNNING_POLL_INTERVAL_MS = 250;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface ChatStreamServiceOptions extends Pick<ChatReadService, "getRunStreamState"> {
  changes?: ResourceChangeSource;
}

export function createChatStreamService({ getRunStreamState, changes }: ChatStreamServiceOptions) {
  async function streamRun(
    context: AuthContext | null,
    chatRunId: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<ChatRunStreamEvent>> {
    signal.throwIfAborted();

    const initial = await getRunStreamState(context, chatRunId, signal);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<ChatRunStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;
      let previousAttempt = 0;
      let previousSequence = -1;
      let subscription: ResourceChangeSubscription | undefined;
      const closeSubscription = () => subscription?.close();

      try {
        signal.throwIfAborted();
        if (
          changes &&
          (current.snapshot.run.status === "queued" || current.snapshot.run.status === "running")
        ) {
          const { run } = ChatRunSnapshotEventSchema.parse({
            type: "chat.run.snapshot",
            data: current.snapshot,
          }).data;
          subscription = changes.subscribe({
            resource: "chat_run",
            merchantId: run.merchantId,
            mode: run.mode,
            resourceId: run.id,
          });
          signal.addEventListener("abort", closeSubscription, { once: true });
          signal.throwIfAborted();
          current = await getRunStreamState(context, chatRunId, signal);
          signal.throwIfAborted();
        }
        while (!signal.aborted) {
          const snapshot = ChatRunStreamEventSchema.parse({
            type: "chat.run.snapshot",
            data: current.snapshot,
          });
          const fingerprint = JSON.stringify(current.snapshot.run);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          signal.throwIfAborted();

          const status = current.snapshot.run.status;

          if (status === "succeeded" || status === "failed") {
            return;
          }

          if (status === "running" && current.progress) {
            const progress = ChatRunProgressEventSchema.parse(current.progress);

            if (progress.data.chatRunId.toLowerCase() !== current.snapshot.run.id.toLowerCase()) {
              throw new Error("Chat progress run mismatch.");
            }

            const { attempt, sequence } = progress.data;

            const newer =
              attempt > previousAttempt ||
              (attempt === previousAttempt && sequence > previousSequence);

            if (newer) {
              previousAttempt = attempt;
              previousSequence = sequence;
              yield progress;
            }
          }

          if (subscription) {
            await subscription.wait({ signal, timeoutMs: NOTIFICATION_FALLBACK_MS });
          } else {
            await sleep(
              status === "running" ? RUNNING_POLL_INTERVAL_MS : QUEUED_POLL_INTERVAL_MS,
              signal,
            );
          }

          signal.throwIfAborted();

          current = await getRunStreamState(context, chatRunId, signal);

          signal.throwIfAborted();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield ChatRunStreamEventSchema.parse({
          type: "chat.stream.error",
          data: {
            code: accessDenied ? "access_denied" : "stream_unavailable",
          },
        });
      } finally {
        signal.removeEventListener("abort", closeSubscription);
        closeSubscription();
      }
    }

    return events();
  }

  return { streamRun };
}

export type ChatStreamService = ReturnType<typeof createChatStreamService>;
