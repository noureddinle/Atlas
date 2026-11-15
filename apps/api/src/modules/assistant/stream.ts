import type { AssistantJobStreamEvent } from "@software/contract";
import {
  AssistantJobProgressEventSchema,
  AssistantJobSnapshotEventSchema,
  AssistantJobStreamEventSchema,
} from "@software/contract";
import { type ResourceChangeSource, type ResourceChangeSubscription, sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { AssistantReadService } from "./reads.js";

const QUEUED_POLL_INTERVAL_MS = 2_000;
const RUNNING_POLL_INTERVAL_MS = 250;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface AssistantStreamServiceOptions
  extends Pick<AssistantReadService, "getJobStreamState"> {
  changes?: ResourceChangeSource;
}

export function createAssistantStreamService({
  getJobStreamState,
  changes,
}: AssistantStreamServiceOptions) {
  async function streamJob(
    context: AuthContext | null,
    assistantJobId: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<AssistantJobStreamEvent>> {
    signal.throwIfAborted();

    const initial = await getJobStreamState(context, assistantJobId, signal);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<AssistantJobStreamEvent> {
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
          (current.snapshot.job.status === "queued" || current.snapshot.job.status === "running")
        ) {
          const { job } = AssistantJobSnapshotEventSchema.parse({
            type: "assistant.job.snapshot",
            data: current.snapshot,
          }).data;
          subscription = changes.subscribe({
            resource: "assistant_job",
            merchantId: job.merchantId,
            mode: job.mode,
            resourceId: job.id,
          });
          signal.addEventListener("abort", closeSubscription, { once: true });
          signal.throwIfAborted();
          current = await getJobStreamState(context, assistantJobId, signal);
          signal.throwIfAborted();
        }
        while (!signal.aborted) {
          const snapshot = AssistantJobStreamEventSchema.parse({
            type: "assistant.job.snapshot",
            data: current.snapshot,
          });
          const fingerprint = JSON.stringify(current.snapshot.job);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          signal.throwIfAborted();

          const status = current.snapshot.job.status;

          if (status === "succeeded" || status === "failed") {
            return;
          }

          if (status === "running" && current.progress) {
            const progress = AssistantJobProgressEventSchema.parse(current.progress);

            if (
              progress.data.assistantJobId.toLowerCase() !== current.snapshot.job.id.toLowerCase()
            ) {
              throw new Error("Assistant progress job mismatch.");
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

          current = await getJobStreamState(context, assistantJobId, signal);

          signal.throwIfAborted();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield AssistantJobStreamEventSchema.parse({
          type: "assistant.stream.error",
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

  return { streamJob };
}

export type AssistantStreamService = ReturnType<typeof createAssistantStreamService>;
