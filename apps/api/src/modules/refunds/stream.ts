import {
  RefundSnapshotEventSchema,
  RefundStreamErrorEventSchema,
  type RefundStreamEvent,
} from "@software/contract";
import { type ResourceChangeSource, type ResourceChangeSubscription, sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { RefundStreamReadService } from "./reads.js";

const POLL_INTERVAL_MS = 2_000;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface RefundStreamServiceOptions extends Pick<RefundStreamReadService, "getSnapshot"> {
  changes?: ResourceChangeSource;
}

export function createRefundStreamService({ getSnapshot, changes }: RefundStreamServiceOptions) {
  async function stream(
    context: AuthContext | null,
    refundId: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<RefundStreamEvent>> {
    signal.throwIfAborted();

    const initial = await getSnapshot(context, refundId, signal);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<RefundStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;
      let subscription: ResourceChangeSubscription | undefined;

      const closeSubscription = () => subscription?.close();

      try {
        signal.throwIfAborted();

        if (changes && ["requested", "processing", "pending"].includes(current.refund.status)) {
          const { refund } = RefundSnapshotEventSchema.parse({
            type: "refund.snapshot",
            data: current,
          }).data;

          subscription = changes.subscribe({
            resource: "refund",
            merchantId: refund.merchantId,
            mode: refund.mode,
            resourceId: refund.id,
          });

          signal.addEventListener("abort", closeSubscription, {
            once: true,
          });
          signal.throwIfAborted();

          // Catch changes occurring between the first read and subscription.
          current = await getSnapshot(context, refundId, signal);
          signal.throwIfAborted();
        }

        while (!signal.aborted) {
          const snapshot = RefundSnapshotEventSchema.parse({
            type: "refund.snapshot",
            data: current,
          });

          const fingerprint = JSON.stringify(snapshot.data.refund);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          signal.throwIfAborted();

          const status = snapshot.data.refund.status;

          if (!["requested", "processing", "pending"].includes(status)) {
            return;
          }

          if (subscription) {
            await subscription.wait({
              signal,
              timeoutMs: NOTIFICATION_FALLBACK_MS,
            });
          } else {
            await sleep(POLL_INTERVAL_MS, signal);
          }

          signal.throwIfAborted();

          current = await getSnapshot(context, refundId, signal);

          signal.throwIfAborted();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield RefundStreamErrorEventSchema.parse({
          type: "refund.stream.error",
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

  return { stream };
}

export type RefundStreamService = ReturnType<typeof createRefundStreamService>;
