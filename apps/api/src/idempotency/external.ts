import { releaseIdempotentRequest, withTransaction } from "@software/db";
import {
  claimIdempotency,
  finishIdempotency,
  prepareIdempotency,
  replayIdempotency,
} from "./lifecycle.js";
import type { ExternalIdempotencyOptions, IdempotencyPayload } from "./types.js";

/** Commit the durable business claim before I/O. The effect must support recovery. */
export async function executeExternalIdempotently<T extends IdempotencyPayload, Prepared>(
  options: ExternalIdempotencyOptions<T, Prepared>,
): Promise<T> {
  const request = prepareIdempotency(options);
  const stage = await withTransaction(options.db, async (trx) => {
    await options.authorize(trx);
    const claim = await claimIdempotency(trx, request);
    if (claim.state === "replay") {
      return {
        state: "replay" as const,
        response: await replayIdempotency(options, request, claim),
      };
    }
    return {
      state: "prepared" as const,
      lockToken: claim.lock_token,
      input: await options.prepare(trx),
    };
  });
  if (stage.state === "replay") return stage.response;
  try {
    const response = await options.execute(stage.input);
    return await withTransaction(options.db, (trx) =>
      finishIdempotency(trx, options, request, stage.lockToken, response),
    );
  } catch (error) {
    try {
      await withTransaction(options.db, (trx) =>
        releaseIdempotentRequest(trx, {
          ...request.request,
          lock_token: stage.lockToken,
        }),
      );
    } catch {
      // The lease can expire if cleanup fails. Business state still prevents resubmission.
    }
    throw error;
  }
}
