import type { AssistantJobStreamEvent } from "@software/contract";
import { AssistantJobStreamEventSchema } from "@software/contract";
import { sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { AssistantReadService } from "./reads.js";

const RECHECK_INTERVAL_MS = 2_000;

export function createAssistantStreamService({ getJob }: Pick<AssistantReadService, "getJob">) {
  async function streamJob(
    context: AuthContext | null,
    assistantJobId: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<AssistantJobStreamEvent>> {
    signal.throwIfAborted();

    const initial = await getJob(context, assistantJobId);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<AssistantJobStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;

      try {
        while (!signal.aborted) {
          const snapshot = AssistantJobStreamEventSchema.parse({
            type: "assistant.job.snapshot",
            data: current,
          });
          const fingerprint = JSON.stringify(current.job);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          if (current.job.status === "succeeded" || current.job.status === "failed") {
            return;
          }

          await sleep(RECHECK_INTERVAL_MS, signal);
          signal.throwIfAborted();

          current = await getJob(context, assistantJobId);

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
      }
    }

    return events();
  }

  return { streamJob };
}

export type AssistantStreamService = ReturnType<typeof createAssistantStreamService>;
