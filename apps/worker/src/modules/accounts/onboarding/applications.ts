import type { ProcessAccountApplicationPayload } from "@atlas/contract";
import {
  claimAccountApplicationSubmission,
  recordAccountApplicationResult,
  withTransaction,
} from "@atlas/db";
import { AccountOnboardingProcessingError } from "./errors.js";
import { appendApplicationEvent } from "./events.js";
import type {
  AccountApplicationProcessingOutcome,
  AccountApplicationsProcessorOptions,
} from "./types.js";

const actor = { kind: "worker", name: "process-account-application" } as const;

export function createAccountApplicationsProcessor({
  db,
  submitApplication,
  recoverApplication,
  enqueueOpening,
}: AccountApplicationsProcessorOptions) {
  if (typeof submitApplication !== "function" || typeof recoverApplication !== "function") {
    throw new Error("Application submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessAccountApplicationPayload,
    signal?: AbortSignal,
  ): Promise<AccountApplicationProcessingOutcome> {
    signal?.throwIfAborted();
    const target = {
      merchant_id: payload.merchantId.toLowerCase(),
      application_id: payload.applicationId.toLowerCase(),
    };

    // Commit the claim before partner I/O.
    const claim = await withTransaction(db, (trx) =>
      claimAccountApplicationSubmission(trx, { ...target, actor }),
    );

    signal?.throwIfAborted();
    const result = claim.claimed
      ? await submitApplication(claim, signal)
      : await recoverApplication(claim, signal);
    signal?.throwIfAborted();

    if (result === null) throw new AccountOnboardingProcessingError("recovery_pending");

    if (
      typeof result !== "object" ||
      result.application_id !== claim.application.id ||
      result.merchant_id !== claim.application.merchant_id ||
      result.payment_provider_id !== claim.application.payment_provider_id ||
      !["under_review", "approved", "rejected"].includes(result.status)
    ) {
      throw new AccountOnboardingProcessingError("result_binding_mismatch");
    }

    const recorded = await withTransaction(db, async (trx) => {
      const outcome = await recordAccountApplicationResult(trx, {
        ...target,
        actor,
        payment_provider_id: result.payment_provider_id,
        provider_application_reference: result.provider_application_reference,
        status: result.status,
      });

      if (outcome.changed) {
        await appendApplicationEvent(trx, outcome.application, outcome.main_account_opening);
      }

      // Approval initiates the opening; the account becomes active only later.
      if (outcome.main_account_opening !== null) {
        await enqueueOpening(trx, {
          merchant_id: outcome.main_account_opening.merchant_id,
          main_account_opening_id: outcome.main_account_opening.id,
        });
      }

      signal?.throwIfAborted();
      return outcome;
    });

    const status = recorded.application.status;
    return {
      applicationId: recorded.application.id,
      status: status === "draft" ? "submitted" : status,
      eventsCreated: Number(recorded.changed),
    };
  }

  return { process };
}

export type AccountApplicationsProcessor = ReturnType<typeof createAccountApplicationsProcessor>;
