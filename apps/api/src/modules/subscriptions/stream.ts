import {
  SubscriptionSnapshotEventSchema,
  SubscriptionStreamErrorEventSchema,
  type SubscriptionStreamEvent,
} from "@software/contract";
import { type ResourceChangeSource, type ResourceChangeSubscription, sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { SubscriptionStreamReadService } from "./reads.js";

const POLL_INTERVAL_MS = 2_000;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface SubscriptionStreamServiceOptions
  extends Pick<SubscriptionStreamReadService, "getSnapshot"> {
  changes?: ResourceChangeSource;
}

export function createSubscriptionStreamService({
  getSnapshot,
  changes,
}: SubscriptionStreamServiceOptions) {
  async function stream(
    context: AuthContext | null,
    subscriptionId: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<SubscriptionStreamEvent>> {
    signal.throwIfAborted();

    const initial = await getSnapshot(context, subscriptionId, signal);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<SubscriptionStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;
      let watcher: ResourceChangeSubscription | undefined;

      const closeWatcher = () => watcher?.close();

      try {
        signal.throwIfAborted();

        if (changes) {
          const { subscription } = SubscriptionSnapshotEventSchema.parse({
            type: "subscription.snapshot",
            data: current,
          }).data;

          watcher = changes.subscribe({
            resource: "subscription",
            merchantId: subscription.merchantId,
            mode: subscription.mode,
            resourceId: subscription.id,
          });

          signal.addEventListener("abort", closeWatcher, { once: true });
          signal.throwIfAborted();

          // Reconcile changes between preflight and subscription.
          current = await getSnapshot(context, subscriptionId, signal);
          signal.throwIfAborted();
        }

        while (!signal.aborted) {
          const snapshot = SubscriptionSnapshotEventSchema.parse({
            type: "subscription.snapshot",
            data: current,
          });

          const fingerprint = JSON.stringify(snapshot.data);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          signal.throwIfAborted();

          if (watcher) {
            await watcher.wait({
              signal,
              timeoutMs: NOTIFICATION_FALLBACK_MS,
            });
          } else {
            await sleep(POLL_INTERVAL_MS, signal);
          }

          signal.throwIfAborted();

          current = await getSnapshot(context, subscriptionId, signal);

          signal.throwIfAborted();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield SubscriptionStreamErrorEventSchema.parse({
          type: "subscription.stream.error",
          data: {
            code: accessDenied ? "access_denied" : "stream_unavailable",
          },
        });
      } finally {
        signal.removeEventListener("abort", closeWatcher);
        closeWatcher();
      }
    }

    return events();
  }

  return { stream };
}

export type SubscriptionStreamService = ReturnType<typeof createSubscriptionStreamService>;
