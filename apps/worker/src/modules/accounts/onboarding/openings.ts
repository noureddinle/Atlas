import type { ProcessMainAccountOpeningPayload } from "@atlas/contract";
import {
  claimMainAccountOpening,
  confirmMainAccountOpeningActivated,
  confirmMainAccountOpeningFailed,
  findMainAccountOpeningById,
  lockMerchantById,
  MainAccountOpeningError,
  recordMainAccountOpeningSubmission,
  rejectMainAccountOpeningBeforeDispatch,
  withTransaction,
} from "@atlas/db";
import { AccountOnboardingProcessingError } from "./errors.js";
import type {
  MainAccountOpeningProcessingOutcome,
  MainAccountOpeningsServiceOptions,
} from "./types.js";

const actor = { kind: "worker", name: "process-main-account-opening" } as const;

export function createMainAccountOpeningsProcessor({
  db,
  submitAccountOpening,
  recoverAccountOpening,
}: MainAccountOpeningsServiceOptions) {
  if (typeof submitAccountOpening !== "function" || typeof recoverAccountOpening !== "function") {
    throw new Error("Main account opening submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessMainAccountOpeningPayload,
    signal?: AbortSignal,
  ): Promise<MainAccountOpeningProcessingOutcome> {
    signal?.throwIfAborted();
    const target = {
      merchant_id: payload.merchantId.toLowerCase(),
      main_account_opening_id: payload.mainAccountOpeningId.toLowerCase(),
    };

    const prepared = await withTransaction(db, async (trx) => {
      if (!(await lockMerchantById(trx, target.merchant_id))) {
        throw new MainAccountOpeningError("merchant_not_found");
      }

      const current = await findMainAccountOpeningById(trx, target);
      if (!current) throw new MainAccountOpeningError("main_account_opening_not_found");
      if (current.status !== "opening") {
        return { kind: "already_final" as const, id: current.id };
      }

      try {
        return {
          kind: "dispatch" as const,
          claim: await claimMainAccountOpening(trx, {
            ...target,
            actor,
          }),
        };
      } catch (error) {
        // Nothing was sent: a merchant suspended before dispatch fails locally.
        if (
          !(error instanceof MainAccountOpeningError) ||
          error.code !== "merchant_not_eligible" ||
          current.opening_started_at !== null
        ) {
          throw error;
        }

        const rejected = await rejectMainAccountOpeningBeforeDispatch(trx, {
          ...target,
          actor,
        });
        return { kind: "rejected" as const, id: rejected.main_account_opening.id };
      }
    });

    signal?.throwIfAborted();
    if (prepared.kind !== "dispatch") {
      return {
        mainAccountOpeningId: prepared.id,
        status: prepared.kind === "rejected" ? "failed" : "already_final",
      };
    }

    const { claim } = prepared;
    const expected = claim.main_account_opening;
    const result = claim.claimed
      ? await submitAccountOpening(claim, signal)
      : await recoverAccountOpening(claim, signal);
    signal?.throwIfAborted();

    if (result === null) throw new AccountOnboardingProcessingError("recovery_pending");

    if (
      typeof result !== "object" ||
      result.main_account_opening_id !== expected.id ||
      result.merchant_id !== expected.merchant_id ||
      result.payment_provider_id !== expected.payment_provider_id ||
      !["pending", "active", "failed"].includes(result.status)
    ) {
      throw new AccountOnboardingProcessingError("result_binding_mismatch");
    }

    const recorded = await withTransaction(db, async (trx) => {
      const input = {
        ...target,
        actor,
        payment_provider_id: result.payment_provider_id,
      };
      const outcome =
        result.status === "pending"
          ? await recordMainAccountOpeningSubmission(trx, {
              ...input,
              provider_account_reference: result.provider_account_reference,
            })
          : result.status === "active"
            ? await confirmMainAccountOpeningActivated(trx, {
                ...input,
                provider_account_reference: result.provider_account_reference,
                rib_last4: result.rib_last4,
              })
            : await confirmMainAccountOpeningFailed(trx, {
                ...input,
                provider_account_reference: result.provider_account_reference,
              });
      signal?.throwIfAborted();
      return outcome.main_account_opening;
    });

    return {
      mainAccountOpeningId: recorded.id,
      status: recorded.status === "opening" ? "pending" : recorded.status,
    };
  }

  return { process };
}

export type MainAccountOpeningsProcessor = ReturnType<typeof createMainAccountOpeningsProcessor>;
