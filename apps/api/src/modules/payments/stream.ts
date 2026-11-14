import {
  PaymentSnapshotEventSchema,
  PaymentStreamErrorEventSchema,
  type PaymentStreamEvent,
} from "@software/contract";
import {
  type ResourceChangeSource,
  type ResourceChangeSubscription,
  sleep,
} from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { PaymentStreamReadService } from "./reads.js";

const POLL_INTERVAL_MS = 2_000;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface PaymentStreamServiceOptions
  extends Pick<PaymentStreamReadService, "getSnapshot"> {
  changes?: ResourceChangeSource;
}

export function createPaymentStreamService({
  getSnapshot,
  changes,
}: PaymentStreamServiceOptions) {
  async function stream(
    context: AuthContext | null,
    paymentId: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<PaymentStreamEvent>> {
    signal.throwIfAborted();

    const initial = await getSnapshot(context, paymentId, signal);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<PaymentStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;
      let subscription: ResourceChangeSubscription | undefined;

      const closeSubscription = () => subscription?.close();

      try {
        signal.throwIfAborted();

        if (
          changes &&
          (current.payment.status === "created" ||
            current.payment.status === "pending")
        ) {
          const { payment } = PaymentSnapshotEventSchema.parse({
            type: "payment.snapshot",
            data: current,
          }).data;

          subscription = changes.subscribe({
            resource: "payment",
            merchantId: payment.merchantId,
            mode: payment.mode,
            resourceId: payment.id,
          });

          signal.addEventListener("abort", closeSubscription, {
            once: true,
          });
          signal.throwIfAborted();

          // Catch changes occurring between the first read and subscription.
          current = await getSnapshot(context, paymentId, signal);
          signal.throwIfAborted();
        }

        while (!signal.aborted) {
          const snapshot = PaymentSnapshotEventSchema.parse({
            type: "payment.snapshot",
            data: current,
          });

          const fingerprint = JSON.stringify(snapshot.data.payment);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          signal.throwIfAborted();

          const status = snapshot.data.payment.status;

          if (status !== "created" && status !== "pending") {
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

          current = await getSnapshot(context, paymentId, signal);

          signal.throwIfAborted();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(
            error.code,
          );

        yield PaymentStreamErrorEventSchema.parse({
          type: "payment.stream.error",
          data: {
            code: accessDenied
              ? "access_denied"
              : "stream_unavailable",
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

export type PaymentStreamService = ReturnType<
  typeof createPaymentStreamService
>;