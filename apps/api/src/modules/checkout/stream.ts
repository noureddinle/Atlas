import {
  PublicCheckoutSnapshotEventSchema,
  PublicCheckoutStreamErrorEventSchema,
  type PublicCheckoutStreamEvent,
} from "@software/contract";
import { sleep } from "@software/infra";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import type { CheckoutPublicService } from "./public.js";

const POLL_INTERVAL_MS = 2_000;

export function createCheckoutStreamService({
  publicGet,
}: Pick<CheckoutPublicService, "publicGet">) {
  async function publicStream(
    context: AuthContext | null,
    token: string,
    signal: AbortSignal,
  ): Promise<AsyncIterable<PublicCheckoutStreamEvent>> {
    signal.throwIfAborted();

    const initial = await publicGet(context, token, signal);

    signal.throwIfAborted();

    async function* events(): AsyncGenerator<PublicCheckoutStreamEvent> {
      let current = initial;
      let previousSnapshot: string | undefined;

      try {
        while (!signal.aborted) {
          const snapshot = PublicCheckoutSnapshotEventSchema.parse({
            type: "checkout.snapshot",
            data: current,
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

          await sleep(POLL_INTERVAL_MS, signal);

          signal.throwIfAborted();

          current = await publicGet(context, token, signal);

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
      }
    }

    return events();
  }

  return { publicStream };
}

export type CheckoutStreamService = ReturnType<typeof createCheckoutStreamService>;
