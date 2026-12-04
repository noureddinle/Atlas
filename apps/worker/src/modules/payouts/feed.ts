import type { PollPayoutReturnsPayload } from "@atlas/contract";
import {
  type JobHandler,
  type JobQueue,
  pollPayoutReturnsJob,
  publishOutboxJob,
} from "@atlas/infra";
import { describePayoutFailure } from "./errors.js";
import type { PayoutReturnRecorder } from "./returns.js";
import type { PayoutReturnsServiceOptions } from "./types.js";

const LOOKBACK_MS = 14 * 24 * 60 * 60_000;
const MAX_PAGE_SIZE = 100;
const DEDUP_WINDOW_SECONDS = 60;

export interface PayoutReturnsHandlerOptions
  extends Pick<PayoutReturnsServiceOptions, "fetchPayoutReturns"> {
  recorder: PayoutReturnRecorder;
  queue: Pick<JobQueue, "send">;
}

export function createPayoutReturnsHandler({
  fetchPayoutReturns,
  recorder,
  queue,
}: PayoutReturnsHandlerOptions): JobHandler<PollPayoutReturnsPayload> {
  if (typeof fetchPayoutReturns !== "function") {
    throw new Error("Payout return retrieval must be configured.");
  }

  return async (payload, context) => {
    context.signal.throwIfAborted();

    const since = payload.cursor?.since ?? new Date(Date.now() - LOOKBACK_MS).toISOString();
    const page = await fetchPayoutReturns(
      { since: new Date(since), page: payload.cursor?.page ?? null },
      context.signal,
    );
    context.signal.throwIfAborted();

    if (
      !page ||
      !Array.isArray(page.items) ||
      page.items.length > MAX_PAGE_SIZE ||
      (page.nextPage !== null && !/^[!-~]{1,512}$/.test(page.nextPage))
    ) {
      throw new Error("Payout return feed returned an invalid page.");
    }

    let recorded = 0;
    let replayed = 0;
    let deferred = 0;
    let rejected = 0;
    let eventsCreated = 0;

    for (const item of page.items) {
      context.signal.throwIfAborted();

      try {
        const outcome = await recorder.record(item, context.signal);
        eventsCreated += outcome.eventsCreated;
        if (outcome.replayed) replayed += 1;
        else recorded += 1;
      } catch (error) {
        context.signal.throwIfAborted();

        const failure =
          describePayoutFailure(error) ??
          // Thrown by input validation in the return command: the report itself is bad.
          (error instanceof RangeError
            ? { permanent: true, code: "payout_return_invalid" }
            : undefined);

        if (!failure) throw error;

        const details = {
          merchantId: item.merchant_id,
          payoutId: item.payout_id,
          code: failure.code,
        };

        if (failure.permanent) {
          rejected += 1;
          context.logger.error(details, "Payout return requires review");
        } else {
          deferred += 1;
          context.logger.warn(details, "Payout return deferred");
        }
      }
    }

    context.signal.throwIfAborted();

    if (eventsCreated > 0) {
      const id = await queue.send(publishOutboxJob, { version: 1 });
      if (id === null) throw new Error("Could not wake payout event publication.");
    }

    if (page.nextPage !== null) {
      await queue.send(
        pollPayoutReturnsJob,
        { version: 1, cursor: { since, page: page.nextPage } },
        {
          singletonKey: `${since}:${page.nextPage}`,
          singletonSeconds: DEDUP_WINDOW_SECONDS,
        },
      );
    }

    context.signal.throwIfAborted();

    context.logger.info(
      { since, received: page.items.length, recorded, replayed, deferred, rejected },
      "Payout return page processed",
    );
  };
}
