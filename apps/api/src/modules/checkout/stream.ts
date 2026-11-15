import {
  PublicCheckoutSnapshotEventSchema,
  PublicCheckoutStreamErrorEventSchema,
  type PublicCheckoutStreamEvent,
} from "@software/contract";
import { type ResourceChangeSource, type ResourceChangeSubscription, sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { CheckoutStreamReadService } from "./public.js";

const POLL_INTERVAL_MS = 2_000;
const NOTIFICATION_FALLBACK_MS = 15_000;

export interface CheckoutStreamServiceOptions
  extends Pick<CheckoutStreamReadService, "getSnapshot"> {
  changes?: ResourceChangeSource;
}

export function createCheckoutStreamService({
  getSnapshot,
  changes,
}: CheckoutStreamServiceOptions) {
  async function publicStream(
    context: AuthContext | null,
    token: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<PublicCheckoutStreamEvent>> {
    signal.throwIfAborted();

    const initial = await getSnapshot(context, token, signal);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<PublicCheckoutStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;
      let subscription: ResourceChangeSubscription | undefined;

      const closeSubscription = () => subscription?.close();

      try {
        signal.throwIfAborted();

        if (
          changes &&
          (current.snapshot.checkoutSession.status === "open" ||
            current.snapshot.checkoutSession.status === "redirected")
        ) {
          PublicCheckoutSnapshotEventSchema.parse({
            type: "checkout.snapshot",
            data: current.snapshot,
          });

          subscription = changes.subscribe(current.target);
          signal.addEventListener("abort", closeSubscription, { once: true });
          signal.throwIfAborted();

          // Reconcile any change between preflight and subscription.
          current = await getSnapshot(context, token, signal);
          signal.throwIfAborted();
        }

        while (!signal.aborted) {
          const snapshot = PublicCheckoutSnapshotEventSchema.parse({
            type: "checkout.snapshot",
            data: current.snapshot,
          });
          const fingerprint = JSON.stringify(snapshot.data.checkoutSession);

          if (fingerprint !== previousSnapshot) {
            previousSnapshot = fingerprint;
            yield snapshot;
          }

          signal.throwIfAborted();

          const status = snapshot.data.checkoutSession.status;

          if (status !== "open" && status !== "redirected") {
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
          current = await getSnapshot(context, token, signal);
          signal.throwIfAborted();
        }
      } catch (error) {
        if (signal.aborted) return;

        const accessDenied =
          error instanceof AppError &&
          ["unauthorized", "forbidden", "not_found"].includes(error.code);

        yield PublicCheckoutStreamErrorEventSchema.parse({
          type: "checkout.stream.error",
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

  return { publicStream };
}

export type CheckoutStreamService = ReturnType<typeof createCheckoutStreamService>;
