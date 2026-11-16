import {
  InvoiceSnapshotEventSchema,
  InvoiceStreamErrorEventSchema,
  type InvoiceStreamEvent,
} from "@software/contract";
import { type ResourceChangeSource, type ResourceChangeSubscription, sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { InvoiceStreamReadService } from "./reads.js";

const POLL_INTERVAL_MS = 2_000;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface InvoiceStreamServiceOptions extends Pick<InvoiceStreamReadService, "getSnapshot"> {
  changes?: ResourceChangeSource;
}

export function createInvoiceStreamService({ getSnapshot, changes }: InvoiceStreamServiceOptions) {
  async function stream(
    context: AuthContext | null,
    invoiceId: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<InvoiceStreamEvent>> {
    signal.throwIfAborted();

    const initial = await getSnapshot(context, invoiceId, signal);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<InvoiceStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;
      let subscription: ResourceChangeSubscription | undefined;

      const closeSubscription = () => subscription?.close();

      try {
        signal.throwIfAborted();

        if (changes) {
          const { invoice } = InvoiceSnapshotEventSchema.parse({
            type: "invoice.snapshot",
            data: current,
          }).data;

          subscription = changes.subscribe({
            resource: "invoice",
            merchantId: invoice.merchantId,
            mode: invoice.mode,
            resourceId: invoice.id,
          });

          signal.addEventListener("abort", closeSubscription, { once: true });
          signal.throwIfAborted();

          current = await getSnapshot(context, invoiceId, signal);
          signal.throwIfAborted();
        }

        while (!signal.aborted) {
          const snapshot = InvoiceSnapshotEventSchema.parse({
            type: "invoice.snapshot",
            data: current,
          });

          const fingerprint = JSON.stringify(snapshot.data);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          signal.throwIfAborted();

          if (subscription) {
            await subscription.wait({
              signal,
              timeoutMs: NOTIFICATION_FALLBACK_MS,
            });
          } else {
            await sleep(POLL_INTERVAL_MS, signal);
          }

          signal.throwIfAborted();

          current = await getSnapshot(context, invoiceId, signal);

          signal.throwIfAborted();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield InvoiceStreamErrorEventSchema.parse({
          type: "invoice.stream.error",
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

export type InvoiceStreamService = ReturnType<typeof createInvoiceStreamService>;
