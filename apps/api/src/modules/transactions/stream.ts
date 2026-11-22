import {
  type MerchantModeParams,
  TransactionsChangedEventSchema,
  TransactionsStreamErrorEventSchema,
  type TransactionsStreamEvent,
} from "@atlas/contract";
import {
  type ResourceChangeSource,
  type ResourceChangeSubscription,
  sleep,
} from "@atlas/infra";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";

const MIN_REFRESH_INTERVAL_MS = 1_000;
const POLL_INTERVAL_MS = 2_000;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface TransactionsStreamServiceOptions {
  getScope(
    context: AuthContext | null,
    signal: AbortSignal,
  ): Promise<MerchantModeParams>;
  changes?: ResourceChangeSource;
}

export function createTransactionsStreamService({
  getScope,
  changes,
}: TransactionsStreamServiceOptions) {
  async function stream(
    context: AuthContext | null,
    signal: AbortSignal,
  ): Promise<AsyncIterable<TransactionsStreamEvent>> {
    signal.throwIfAborted();

    const initialScope = await getScope(context, signal);

    signal.throwIfAborted();

    const initial = TransactionsChangedEventSchema.parse({
      type: "transactions.changed",
      data: initialScope,
    }).data;

    async function* events(): AsyncGenerator<TransactionsStreamEvent> {
      let subscription: ResourceChangeSubscription | undefined;
      let lastEmissionAt = performance.now() - MIN_REFRESH_INTERVAL_MS;

      const closeSubscription = () => subscription?.close();

      try {
        signal.throwIfAborted();

        if (changes) {
          subscription = changes.subscribe({
            resource: "transaction_feed",
            merchantId: initial.merchantId,
            mode: initial.mode,
            resourceId: initial.merchantId,
          });

          signal.addEventListener("abort", closeSubscription, {
            once: true,
          });
        }

        while (!signal.aborted) {
          const delay =
            MIN_REFRESH_INTERVAL_MS -
            (performance.now() - lastEmissionAt);

          if (delay > 0) {
            await sleep(Math.ceil(delay), signal);
          }

          signal.throwIfAborted();

          const scope = await getScope(context, signal);

          signal.throwIfAborted();

          const event = TransactionsChangedEventSchema.parse({
            type: "transactions.changed",
            data: scope,
          });

          if (
            event.data.merchantId !== initial.merchantId ||
            event.data.mode !== initial.mode
          ) {
            throw new AppError("forbidden", "Stream scope changed.");
          }

          lastEmissionAt = performance.now();
          yield event;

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
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield TransactionsStreamErrorEventSchema.parse({
          type: "transactions.stream.error",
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

export type TransactionsStreamService = ReturnType<
  typeof createTransactionsStreamService
>;