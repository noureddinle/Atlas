import {
  PayoutSnapshotEventSchema,
  PayoutStreamErrorEventSchema,
  type PayoutStreamEvent,
} from "@software/contract";
import { type ResourceChangeSource, type ResourceChangeSubscription, sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { PayoutStreamReadService } from "./reads.js";

const POLL_INTERVAL_MS = 2_000;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface PayoutStreamServiceOptions extends Pick<PayoutStreamReadService, "getSnapshot"> {
  changes?: ResourceChangeSource;
}

export function createPayoutStreamService({ getSnapshot, changes }: PayoutStreamServiceOptions) {
  async function stream(
    context: AuthContext | null,
    payoutId: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<PayoutStreamEvent>> {
    signal.throwIfAborted();

    const initial = await getSnapshot(context, payoutId, signal);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<PayoutStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;
      let subscription: ResourceChangeSubscription | undefined;

      const closeSubscription = () => subscription?.close();

      try {
        signal.throwIfAborted();

        if (
          changes &&
          (current.payout.status === "requested" || current.payout.status === "processing")
        ) {
          const { payout } = PayoutSnapshotEventSchema.parse({
            type: "payout.snapshot",
            data: current,
          }).data;

          subscription = changes.subscribe({
            resource: "payout",
            merchantId: payout.merchantId,
            mode: payout.mode,
            resourceId: payout.id,
          });

          signal.addEventListener("abort", closeSubscription, {
            once: true,
          });
          signal.throwIfAborted();

          // Catch changes occurring between the first read and subscription.
          current = await getSnapshot(context, payoutId, signal);
          signal.throwIfAborted();
        }

        while (!signal.aborted) {
          const snapshot = PayoutSnapshotEventSchema.parse({
            type: "payout.snapshot",
            data: current,
          });

          const fingerprint = JSON.stringify(snapshot.data.payout);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          signal.throwIfAborted();

          const status = snapshot.data.payout.status;

          if (status !== "requested" && status !== "processing") {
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

          current = await getSnapshot(context, payoutId, signal);

          signal.throwIfAborted();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield PayoutStreamErrorEventSchema.parse({
          type: "payout.stream.error",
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

export type PayoutStreamService = ReturnType<typeof createPayoutStreamService>;
