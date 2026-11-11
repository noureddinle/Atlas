import type { ImportSettlementPayload } from "@software/contract";
import { recordConfirmedSettlement, withTransaction } from "@software/db";
import { SettlementBindingError } from "./errors.js";
import { appendSettlementEvent } from "./events.js";
import type { SettlementsServiceOptions } from "./types.js";

export function createSettlementsProcessor({ db, fetchSettlement }: SettlementsServiceOptions) {
  if (typeof fetchSettlement !== "function")
    throw new Error("Authenticated settlement retrieval must be configured.");
  async function process(payload: ImportSettlementPayload, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const report = await fetchSettlement(payload, signal);
    signal?.throwIfAborted();
    if (
      !report ||
      report.merchant_id !== payload.merchantId.toLowerCase() ||
      report.mode !== payload.mode ||
      report.payment_provider_id !== payload.paymentProviderId ||
      report.provider_reference !== payload.providerReference
    )
      throw new SettlementBindingError();
    return withTransaction(db, async (trx) => {
      signal?.throwIfAborted();
      const result = await recordConfirmedSettlement(trx, {
        ...report,
        actor: { kind: "system", name: "scheduler" },
      });
      if (!result.replayed) await appendSettlementEvent(trx, result.settlement, report);
      signal?.throwIfAborted();
      return {
        settlementId: result.settlement.id,
        replayed: result.replayed,
        eventsCreated: Number(!result.replayed),
      };
    });
  }
  return { process };
}
