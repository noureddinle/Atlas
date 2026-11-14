import type {
  AssistantProgressStore,
  AssistantProgressTarget,
  Logger,
} from "@software/infra";
import { noopLogger } from "@software/infra";
import { AppError } from "@software/shared";

const PUBLISH_INTERVAL_MS = 250;
const MAX_TEXT_CHARS = 16_000;

export interface AssistantProgressPublisherOptions {
  store: Pick<AssistantProgressStore, "write" | "remove">;
  target: AssistantProgressTarget;
  signal: AbortSignal;

  /** Recheck access and the processing lease. Failures stop processing. */
  beforeWrite(): Promise<void>;

  logger?: Pick<Logger, "warn">;
  now?: () => number;
}

/** Create one publisher per claimed attempt and await its methods in order. */
export function createAssistantProgressPublisher({
  store,
  target,
  signal,
  beforeWrite,
  logger = noopLogger,
  now = () => performance.now(),
}: AssistantProgressPublisherOptions) {
  let enabled = true;
  let dirty = true;
  let warned = false;
  let sequence = 0;
  let text = "";
  let lastPublishedAt = Number.NEGATIVE_INFINITY;

  function warnOnce() {
    if (warned) return;
    warned = true;

    logger.warn(
      {
        assistantJobId: target.assistantJobId,
        attempt: target.attempt,
      },
      "Assistant progress publishing is unavailable.",
    );
  }

  function disable() {
    enabled = false;
    dirty = false;
    text = "";
    warnOnce();
  }

  async function flush(): Promise<void> {
    signal.throwIfAborted();
    if (!enabled || !dirty) return;

    await beforeWrite();
    signal.throwIfAborted();

    try {
      const accepted = await store.write(target, {
        type: "assistant.job.progress",
        data: {
          assistantJobId: target.assistantJobId,
          attempt: target.attempt,
          sequence,
          text,
        },
      });

      signal.throwIfAborted();

      if (!accepted) {
        disable();
        return;
      }

      sequence += 1;
      dirty = false;
      lastPublishedAt = now();
    } catch {
      signal.throwIfAborted();
      disable();
    }
  }

  async function append(delta: string): Promise<void> {
    signal.throwIfAborted();
    if (!enabled) return;

    if (sequence === 0) await flush();
    if (!enabled || delta.length === 0) return;

    if (text.length + delta.length > MAX_TEXT_CHARS) {
      throw new AppError(
        "service_unavailable",
        "Assistant service is temporarily unavailable.",
      );
    }

    text += delta;
    dirty = true;

    if (now() - lastPublishedAt >= PUBLISH_INTERVAL_MS) {
      await flush();
    }
  }

  async function clear(): Promise<void> {
    enabled = false;
    dirty = false;
    text = "";

    try {
      await store.remove(target);
    } catch {
      warnOnce();
    }
  }

  return { append, flush, clear };
}

export type AssistantProgressPublisher = ReturnType<
  typeof createAssistantProgressPublisher
>;