import type { ProcessPotClosurePayload } from "@atlas/contract";
import {
  claimPotForClosing,
  confirmPotClosed,
  confirmPotClosureRefused,
  findPotById,
  lockMerchantById,
  PotError,
  withTransaction,
} from "@atlas/db";
import { PotClosureProcessingError } from "./errors.js";
import type { PotClosureProcessingOutcome, PotClosuresServiceOptions } from "./types.js";

const actor = { kind: "worker", name: "process-pot-closure" } as const;

export function createPotClosuresProcessor({
  db,
  submitPotClosure,
  recoverPotClosure,
}: PotClosuresServiceOptions) {
  if (typeof submitPotClosure !== "function" || typeof recoverPotClosure !== "function") {
    throw new Error("Pot closure submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessPotClosurePayload,
    signal?: AbortSignal,
  ): Promise<PotClosureProcessingOutcome> {
    signal?.throwIfAborted();

    const target = {
      merchant_id: payload.merchantId.toLowerCase(),
      pot_id: payload.potId.toLowerCase(),
    };

    const prepared = await withTransaction(db, async (trx) => {
      if (!(await lockMerchantById(trx, target.merchant_id))) {
        throw new PotError("merchant_not_found");
      }

      const current = await findPotById(trx, target);
      if (!current) throw new PotError("pot_not_found");
      if (current.status !== "closing") {
        return { kind: "already_final" as const, potId: current.id };
      }

      const claim = await claimPotForClosing(trx, { ...target, actor });
      signal?.throwIfAborted();
      return { kind: "dispatch" as const, claim };
    });

    signal?.throwIfAborted();
    if (prepared.kind === "already_final") {
      return { potId: prepared.potId, status: "already_final" };
    }

    // The claim has committed. Later attempts recover the same request.
    const { claim } = prepared;
    const result = claim.claimed
      ? await submitPotClosure(claim, signal)
      : await recoverPotClosure(claim, signal);

    signal?.throwIfAborted();
    if (result === null) throw new PotClosureProcessingError("recovery_pending");

    if (
      typeof result !== "object" ||
      result.pot_id !== claim.pot.id ||
      result.merchant_id !== claim.pot.merchant_id ||
      result.payment_provider_id !== claim.pot.payment_provider_id ||
      result.provider_pot_reference !== claim.pot.provider_pot_reference ||
      result.closure_attempt_id !== claim.pot.closure_attempt_id ||
      !["pending", "closed", "refused"].includes(result.status)
    ) {
      throw new PotClosureProcessingError("result_binding_mismatch");
    }

    if (result.status === "pending") {
      return { potId: claim.pot.id, status: "pending" };
    }

    const recorded = await withTransaction(db, async (trx) => {
      const input = {
        ...target,
        payment_provider_id: result.payment_provider_id,
        provider_pot_reference: result.provider_pot_reference,
        closure_attempt_id: result.closure_attempt_id,
        actor,
      };
      const outcome =
        result.status === "closed"
          ? await confirmPotClosed(trx, input)
          : await confirmPotClosureRefused(trx, input);
      signal?.throwIfAborted();
      return outcome.pot;
    });

    return {
      potId: recorded.id,
      status:
        recorded.status === "closed"
          ? "closed"
          : recorded.status === "active"
            ? "active"
            : "already_final",
    };
  }

  return { process };
}

export type PotClosuresProcessor = ReturnType<typeof createPotClosuresProcessor>;
