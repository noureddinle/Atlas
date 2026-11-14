import {
  PaymentSnapshotEventSchema,
  PaymentStreamErrorEventSchema,
  type PaymentStreamEvent,
} from "@software/contract";
import { sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { PaymentStreamReadService } from "./reads.js";

const POLL_INTERVAL_MS = 2_000;

export function createPaymentStreamService({
  getSnapshot,
}: Pick<PaymentStreamReadService, "getSnapshot">) {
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

      try {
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

          await sleep(POLL_INTERVAL_MS, signal);

          signal.throwIfAborted();

          current = await getSnapshot(context, paymentId, signal);

          signal.throwIfAborted();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield PaymentStreamErrorEventSchema.parse({
          type: "payment.stream.error",
          data: {
            code: accessDenied ? "access_denied" : "stream_unavailable",
          },
        });
      }
    }

    return events();
  }

  return { stream };
}

export type PaymentStreamService = ReturnType<typeof createPaymentStreamService>;
