import type { ProcessBusinessAccountOpeningPayload } from "@atlas/contract";
import {
  BusinessAccountError,
  claimBusinessAccountOpening,
  confirmBusinessAccountActivated,
  confirmBusinessAccountFailed,
  findBusinessAccountById,
  lockMerchantById,
  recordBusinessAccountSubmission,
  rejectBusinessAccountOpeningBeforeDispatch,
  withTransaction,
} from "@atlas/db";
import { BusinessOnboardingProcessingError } from "./errors.js";
import type {
  BusinessAccountOpeningProcessingOutcome,
  BusinessAccountOpeningsServiceOptions,
} from "./types.js";

const actor = { kind: "worker", name: "process-business-account-opening" } as const;

export function createBusinessAccountOpeningsProcessor({
  db,
  submitAccountOpening,
  recoverAccountOpening,
}: BusinessAccountOpeningsServiceOptions) {
  if (typeof submitAccountOpening !== "function" || typeof recoverAccountOpening !== "function") {
    throw new Error("Business account opening submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessBusinessAccountOpeningPayload,
    signal?: AbortSignal,
  ): Promise<BusinessAccountOpeningProcessingOutcome> {
    signal?.throwIfAborted();
    const target = {
      merchant_id: payload.merchantId.toLowerCase(),
      business_account_id: payload.businessAccountId.toLowerCase(),
    };

    const prepared = await withTransaction(db, async (trx) => {
      if (!(await lockMerchantById(trx, target.merchant_id))) {
        throw new BusinessAccountError("merchant_not_found");
      }

      const current = await findBusinessAccountById(trx, target);
      if (!current) throw new BusinessAccountError("business_account_not_found");
      if (current.status !== "opening") {
        return { kind: "already_final" as const, id: current.id };
      }

      try {
        return {
          kind: "dispatch" as const,
          claim: await claimBusinessAccountOpening(trx, {
            ...target,
            actor,
          }),
        };
      } catch (error) {
        // Nothing was sent: a merchant suspended before dispatch fails locally.
        if (
          !(error instanceof BusinessAccountError) ||
          error.code !== "merchant_not_eligible" ||
          current.opening_started_at !== null
        ) {
          throw error;
        }

        const rejected = await rejectBusinessAccountOpeningBeforeDispatch(trx, {
          ...target,
          actor,
        });
        return { kind: "rejected" as const, id: rejected.business_account.id };
      }
    });

    signal?.throwIfAborted();
    if (prepared.kind !== "dispatch") {
      return {
        businessAccountId: prepared.id,
        status: prepared.kind === "rejected" ? "failed" : "already_final",
      };
    }

    const { claim } = prepared;
    const expected = claim.business_account;
    const result = claim.claimed
      ? await submitAccountOpening(claim, signal)
      : await recoverAccountOpening(claim, signal);
    signal?.throwIfAborted();

    if (result === null) throw new BusinessOnboardingProcessingError("recovery_pending");

    if (
      typeof result !== "object" ||
      result.business_account_id !== expected.id ||
      result.merchant_id !== expected.merchant_id ||
      result.payment_provider_id !== expected.payment_provider_id ||
      !["pending", "active", "failed"].includes(result.status)
    ) {
      throw new BusinessOnboardingProcessingError("result_binding_mismatch");
    }

    const recorded = await withTransaction(db, async (trx) => {
      const input = {
        ...target,
        actor,
        payment_provider_id: result.payment_provider_id,
      };
      const outcome =
        result.status === "pending"
          ? await recordBusinessAccountSubmission(trx, {
              ...input,
              provider_account_reference: result.provider_account_reference,
            })
          : result.status === "active"
            ? await confirmBusinessAccountActivated(trx, {
                ...input,
                provider_account_reference: result.provider_account_reference,
                rib_last4: result.rib_last4,
              })
            : await confirmBusinessAccountFailed(trx, {
                ...input,
                provider_account_reference: result.provider_account_reference,
              });
      signal?.throwIfAborted();
      return outcome.business_account;
    });

    return {
      businessAccountId: recorded.id,
      status: recorded.status === "opening" ? "pending" : recorded.status,
    };
  }

  return { process };
}

export type BusinessAccountOpeningsProcessor = ReturnType<
  typeof createBusinessAccountOpeningsProcessor
>;
