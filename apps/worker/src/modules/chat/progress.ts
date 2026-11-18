import type { ChatProgressStore, ChatProgressTarget, Logger } from "@software/infra";
import { noopLogger } from "@software/infra";
import { AppError } from "@software/shared";

const PUBLISH_INTERVAL_MS = 250;
const MAX_TEXT_CHARS = 16_000;

export interface ChatProgressPublisherOptions {
  store: Pick<ChatProgressStore, "write" | "remove">;
  target: ChatProgressTarget;
  signal: AbortSignal;

  /** Recheck access and the processing lease. Failures stop processing. */
  beforeWrite(): Promise<void>;

  logger?: Pick<Logger, "warn">;
  now?: () => number;
}

/** Create one publisher per claimed attempt and await its methods in order. */
export function createChatProgressPublisher({
  store,
  target,
  signal,
  beforeWrite,
  logger = noopLogger,
  now = () => performance.now(),
}: ChatProgressPublisherOptions) {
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
        chatRunId: target.chatRunId,
        attempt: target.attempt,
      },
      "Chat progress publishing is unavailable.",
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
        type: "chat.run.progress",
        data: {
          chatRunId: target.chatRunId,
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
      throw new AppError("service_unavailable", "Chat service is temporarily unavailable.");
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

export type ChatProgressPublisher = ReturnType<typeof createChatProgressPublisher>;
