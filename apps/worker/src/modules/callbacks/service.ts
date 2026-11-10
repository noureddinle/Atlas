import {
  claimPendingPaymentProviderCallbacks,
  type DatabaseClient,
  markPaymentProviderCallbackProcessed,
  PaymentProviderCallbackError,
  recordPaymentProviderCallbackFailure,
  rejectPaymentProviderCallback,
  withTransaction,
} from "@software/db";
import { describeCallbackFailure } from "./errors.js";
import { appendCallbackEvents } from "./events.js";
import { processPaymentCallback } from "./processing.js";

export function createPaymentCallbacksService({
  db,
}: {
  db: DatabaseClient;
}) {
  async function processNext(signal?: AbortSignal) {
    signal?.throwIfAborted();

    let callbackId: bigint | undefined;

    try {
      return await withTransaction(db, async (trx) => {
        signal?.throwIfAborted();

        const [callback] =
          await claimPendingPaymentProviderCallbacks(trx, {
            limit: 1,
          });

        if (!callback) {
          return {
            status: "idle" as const,
            eventsCreated: 0,
          };
        }

        callbackId = callback.id;
        signal?.throwIfAborted();

        const result = await processPaymentCallback(trx, callback);
        signal?.throwIfAborted();

        const eventsCreated = await appendCallbackEvents(trx, result);

        await markPaymentProviderCallbackProcessed(trx, {
          callback_id: callback.id,
          payment_id: result.payment.id,
        });

        signal?.throwIfAborted();

        return {
          status: "processed" as const,
          eventsCreated,
        };
      });
    } catch (error) {
      signal?.throwIfAborted();

      const callback_id = callbackId;

      if (callback_id === undefined) {
        throw error;
      }

      const failure = describeCallbackFailure(error);

      // The processing transaction has rolled back before this begins.
      try {
        const status = await withTransaction(db, async (trx) => {
          signal?.throwIfAborted();

          const input = {
            callback_id,
            error_code: failure.code,
          };

          if (failure.terminal) {
            await rejectPaymentProviderCallback(trx, input);
            signal?.throwIfAborted();

            return "rejected" as const;
          }

          const recorded =
            await recordPaymentProviderCallbackFailure(trx, input);

          signal?.throwIfAborted();

          return recorded.processed_at === null
            ? ("retry_scheduled" as const)
            : ("dead_lettered" as const);
        });

        return { status, eventsCreated: 0 };
      } catch (recordingError) {
        // Another worker may have completed it after our rollback.
        if (
          recordingError instanceof PaymentProviderCallbackError &&
          recordingError.code === "callback_not_found"
        ) {
          return {
            status: "stale" as const,
            eventsCreated: 0,
          };
        }

        throw recordingError;
      }
    }
  }

  return { processNext };
}

export type PaymentCallbacksService = ReturnType<
  typeof createPaymentCallbacksService
>;