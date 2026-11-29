import type { ProcessPotTransferPayload } from "@atlas/contract";
import {
  claimPotTransferForProcessing,
  confirmPotTransferFailed,
  confirmPotTransferSucceeded,
  findPotTransferById,
  lockMerchantById,
  PotTransferError,
  type RejectPendingPotTransferInput,
  recordPotTransferSubmission,
  rejectPendingPotTransfer,
  withTransaction,
} from "@atlas/db";
import { PotTransferProcessingError } from "./errors.js";
import type { PotTransferProcessingOutcome, PotTransfersServiceOptions } from "./types.js";

const localFailureCodes: Partial<
  Record<PotTransferError["code"], RejectPendingPotTransferInput["failure_code"]>
> = {
  merchant_not_eligible: "wallet_not_eligible",
  wallet_not_eligible: "wallet_not_eligible",
  payment_provider_not_eligible: "wallet_not_eligible",
  pot_not_eligible: "pot_not_eligible",
  single_transaction_limit: "limits_exceeded",
};

const actor = {
  kind: "worker",
  name: "process-pot-transfer",
} as const;

export function createPotTransfersProcessor({
  db,
  submitPotTransfer,
  recoverPotTransfer,
}: PotTransfersServiceOptions) {
  if (typeof submitPotTransfer !== "function" || typeof recoverPotTransfer !== "function") {
    throw new Error("Pot transfer submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessPotTransferPayload,
    signal?: AbortSignal,
  ): Promise<PotTransferProcessingOutcome> {
    signal?.throwIfAborted();

    const target = {
      merchant_id: payload.merchantId.toLowerCase(),
      pot_transfer_id: payload.potTransferId.toLowerCase(),
    };
    const potId = payload.potId.toLowerCase();

    const prepared = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();

      if (!(await lockMerchantById(trx, target.merchant_id))) {
        throw new PotTransferError("merchant_not_found");
      }

      const current = await findPotTransferById(trx, target);
      if (!current || (current.source_pot_id !== potId && current.destination_pot_id !== potId)) {
        throw new PotTransferError("pot_transfer_not_found");
      }

      signal?.throwIfAborted();

      if (
        current.status === "succeeded" ||
        current.status === "failed" ||
        current.status === "canceled"
      ) {
        return { kind: "already_final" as const, transferId: current.id };
      }

      try {
        const claim = await claimPotTransferForProcessing(trx, {
          ...target,
          actor,
        });

        signal?.throwIfAborted();
        return { kind: "dispatch" as const, claim };
      } catch (error) {
        const failureCode =
          error instanceof PotTransferError ? localFailureCodes[error.code] : undefined;

        if (
          failureCode === undefined ||
          current.status !== "pending" ||
          current.started_at !== null ||
          current.provider_transfer_reference !== null
        ) {
          throw error;
        }

        const rejected = await rejectPendingPotTransfer(trx, {
          ...target,
          actor,
          failure_code: failureCode,
        });

        signal?.throwIfAborted();
        return { kind: "rejected" as const, transferId: rejected.transfer.id };
      }
    });

    signal?.throwIfAborted();

    if (prepared.kind !== "dispatch") {
      return {
        potTransferId: prepared.transferId,
        status: prepared.kind === "rejected" ? "failed" : "already_final",
      };
    }

    const { claim } = prepared;
    const expected = { ...claim.transfer };
    const result = claim.claimed
      ? await submitPotTransfer(claim, signal)
      : await recoverPotTransfer(claim, signal);

    signal?.throwIfAborted();

    if (result === null) {
      throw new PotTransferProcessingError("recovery_pending");
    }

    if (
      typeof result !== "object" ||
      result.pot_transfer_id !== expected.id ||
      result.merchant_id !== expected.merchant_id ||
      result.payment_provider_id !== expected.payment_provider_id ||
      result.source_provider_pot_reference !== claim.source_provider_pot_reference ||
      result.destination_provider_pot_reference !== claim.destination_provider_pot_reference ||
      result.amount_minor !== expected.amount_minor ||
      result.currency !== expected.currency ||
      !["pending", "succeeded", "failed"].includes(result.status)
    ) {
      throw new PotTransferProcessingError("result_binding_mismatch");
    }

    const recorded = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();

      const input = {
        ...target,
        payment_provider_id: result.payment_provider_id,
        source_provider_pot_reference: result.source_provider_pot_reference,
        destination_provider_pot_reference: result.destination_provider_pot_reference,
        provider_transfer_reference: result.provider_transfer_reference,
        amount_minor: result.amount_minor,
        currency: result.currency,
        actor,
      };

      const outcome =
        result.status === "pending"
          ? await recordPotTransferSubmission(trx, {
              ...input,
              provider_transfer_reference: result.provider_transfer_reference,
            })
          : result.status === "succeeded"
            ? await confirmPotTransferSucceeded(trx, {
                ...input,
                provider_transfer_reference: result.provider_transfer_reference,
              })
            : await confirmPotTransferFailed(trx, {
                ...input,
                failure_code: result.failure_code,
              });

      signal?.throwIfAborted();
      return outcome.transfer;
    });

    return {
      potTransferId: recorded.id,
      status:
        recorded.status === "pending" || recorded.status === "processing"
          ? "pending"
          : recorded.status === "canceled"
            ? "already_final"
            : recorded.status,
    };
  }

  return { process };
}

export type PotTransfersProcessor = ReturnType<typeof createPotTransfersProcessor>;
