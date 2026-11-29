import type { ProcessPotOpeningPayload } from "@atlas/contract";
import {
  claimPotForOpening,
  confirmPotOpeningFailed,
  confirmPotOpeningSucceeded,
  findPotById,
  lockMerchantById,
  PotError,
  recordPotOpeningSubmission,
  rejectPotOpeningBeforeDispatch,
  withTransaction,
} from "@atlas/db";
import { PotOpeningProcessingError } from "./errors.js";
import type { PotOpeningProcessingOutcome, PotOpeningsServiceOptions } from "./types.js";

const localRejectionCodes = new Set<PotError["code"]>([
  "merchant_not_eligible",
  "wallet_not_eligible",
  "payment_provider_not_eligible",
]);

const actor = {
  kind: "worker",
  name: "process-pot-opening",
} as const;

export function createPotOpeningsProcessor({
  db,
  submitPotOpening,
  recoverPotOpening,
}: PotOpeningsServiceOptions) {
  if (typeof submitPotOpening !== "function" || typeof recoverPotOpening !== "function") {
    throw new Error("Pot opening submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessPotOpeningPayload,
    signal?: AbortSignal,
  ): Promise<PotOpeningProcessingOutcome> {
    signal?.throwIfAborted();

    const target = {
      merchant_id: payload.merchantId.toLowerCase(),
      pot_id: payload.potId.toLowerCase(),
    };

    const prepared = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();

      if (!(await lockMerchantById(trx, target.merchant_id))) {
        throw new PotError("merchant_not_found");
      }

      const current = await findPotById(trx, target);
      if (!current) throw new PotError("pot_not_found");

      signal?.throwIfAborted();

      if (current.status !== "opening") {
        return { kind: "already_final" as const, potId: current.id };
      }

      try {
        const claim = await claimPotForOpening(trx, { ...target, actor });
        signal?.throwIfAborted();
        return { kind: "dispatch" as const, claim };
      } catch (error) {
        if (
          !(error instanceof PotError) ||
          !localRejectionCodes.has(error.code) ||
          current.opening_started_at !== null
        ) {
          throw error;
        }

        const rejected = await rejectPotOpeningBeforeDispatch(trx, {
          ...target,
          actor,
        });

        signal?.throwIfAborted();
        return { kind: "rejected" as const, potId: rejected.pot.id };
      }
    });

    signal?.throwIfAborted();

    if (prepared.kind !== "dispatch") {
      return {
        potId: prepared.potId,
        status: prepared.kind === "rejected" ? "failed" : "already_final",
      };
    }

    // The claim has committed. Later attempts recover the same instruction.
    const { claim } = prepared;
    const expected = { ...claim.pot };
    const result = claim.claimed
      ? await submitPotOpening(claim, signal)
      : await recoverPotOpening(claim, signal);

    signal?.throwIfAborted();

    if (result === null) {
      throw new PotOpeningProcessingError("recovery_pending");
    }

    if (
      typeof result !== "object" ||
      result.pot_id !== expected.id ||
      result.merchant_id !== expected.merchant_id ||
      result.wallet_id !== expected.wallet_id ||
      result.payment_provider_id !== expected.payment_provider_id ||
      result.currency !== expected.currency ||
      !["pending", "active", "failed"].includes(result.status)
    ) {
      throw new PotOpeningProcessingError("result_binding_mismatch");
    }

    const recorded = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();

      const input = {
        ...target,
        wallet_id: result.wallet_id,
        payment_provider_id: result.payment_provider_id,
        currency: result.currency,
        provider_pot_reference: result.provider_pot_reference,
        actor,
      };

      const outcome =
        result.status === "pending"
          ? await recordPotOpeningSubmission(trx, {
              ...input,
              provider_pot_reference: result.provider_pot_reference,
            })
          : result.status === "active"
            ? await confirmPotOpeningSucceeded(trx, {
                ...input,
                provider_pot_reference: result.provider_pot_reference,
                rib_last4: result.rib_last4,
              })
            : await confirmPotOpeningFailed(trx, input);

      signal?.throwIfAborted();
      return outcome.pot;
    });

    return {
      potId: recorded.id,
      status:
        recorded.status === "opening"
          ? "pending"
          : recorded.status === "active" || recorded.status === "failed"
            ? recorded.status
            : "already_final",
    };
  }

  return { process };
}

export type PotOpeningsProcessor = ReturnType<typeof createPotOpeningsProcessor>;
