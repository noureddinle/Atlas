import type { ProcessAccountVerificationPayload } from "@software/contract";
import {
  appendAuditLog,
  applyAccountVerificationResult,
  claimAccountVerificationDispatch,
  findAccountVerificationById,
  recordAccountVerificationSubmission,
  withTransaction,
} from "@software/db";
import { VerificationProcessingError } from "./errors.js";
import type {
  AccountVerificationDispatch,
  VerificationProcessingOutcome,
  VerificationsServiceOptions,
} from "./types.js";

export function createVerificationsProcessor({
  db,
  submitVerification,
  recoverVerification,
}: VerificationsServiceOptions) {
  if (typeof submitVerification !== "function" || typeof recoverVerification !== "function") {
    throw new Error("Bank verification submission and recovery must be configured.");
  }

  async function process(
    payload: ProcessAccountVerificationPayload,
    signal?: AbortSignal,
  ): Promise<VerificationProcessingOutcome> {
    signal?.throwIfAborted();
    const target = {
      merchant_id: payload.merchantId.toLowerCase(),
      mode: payload.mode,
      account_id: payload.accountId.toLowerCase(),
      payment_provider_id: payload.paymentProviderId,
      verification_id: payload.verificationId.toLowerCase(),
    };
    const prepared = await withTransaction(db, async (trx) => {
      signal?.throwIfAborted();
      const current = await findAccountVerificationById(trx, target);
      if (!current) throw new VerificationProcessingError("verification_not_found");
      if (current.status !== "pending")
        return { kind: "already_final" as const, verificationId: current.id };
      const claimed = await claimAccountVerificationDispatch(trx, target);
      signal?.throwIfAborted();
      if (!claimed) throw new VerificationProcessingError("verification_unavailable");
      if (claimed.verification.status !== "pending") {
        return { kind: "already_final" as const, verificationId: claimed.verification.id };
      }
      if (
        claimed.verification.merchant_payment_provider_account_id === null ||
        claimed.verification.dispatch_started_at === null
      ) {
        throw new VerificationProcessingError("legacy_metadata_missing");
      }
      const dispatch: AccountVerificationDispatch =
        claimed.kind === "already_recorded"
          ? {
              kind: "recovery_required",
              verification: claimed.verification,
              provider_idempotency_key: `software:bank-verification:${claimed.verification.mode}:${claimed.verification.id}`,
            }
          : claimed;
      return { kind: "dispatch" as const, dispatch };
    });
    signal?.throwIfAborted();
    if (prepared.kind === "already_final") {
      return { status: "already_final", verificationId: prepared.verificationId };
    }

    const { dispatch } = prepared;
    const result =
      dispatch.kind === "claimed"
        ? await submitVerification(dispatch, signal)
        : await recoverVerification(dispatch, signal);
    signal?.throwIfAborted();
    if (result === null) throw new VerificationProcessingError("recovery_pending");
    const verification = dispatch.verification;
    if (
      result.verification_id !== verification.id ||
      result.merchant_id !== verification.merchant_id ||
      result.mode !== verification.mode ||
      result.account_id !== verification.account_id ||
      result.payment_provider_id !== verification.payment_provider_id ||
      typeof result.provider_reference !== "string" ||
      result.provider_reference.trim().length === 0 ||
      !["pending", "verified", "rejected", "expired"].includes(result.status)
    )
      throw new VerificationProcessingError("result_binding_mismatch");

    return withTransaction(db, async (trx) => {
      signal?.throwIfAborted();
      const submission = await recordAccountVerificationSubmission(trx, {
        ...target,
        provider_reference: result.provider_reference,
      });
      if (!submission) throw new VerificationProcessingError("result_conflict");
      let recorded = submission.verification;
      if (result.status !== "pending") {
        const applied = await applyAccountVerificationResult(trx, {
          ...target,
          provider_reference: result.provider_reference,
          expected_status: recorded.status,
          status: result.status,
        });
        if (!applied) throw new VerificationProcessingError("result_conflict");
        if (applied.status !== recorded.status) {
          await appendAuditLog(trx, {
            merchant_id: recorded.merchant_id,
            actor: { kind: "system", name: "scheduler" },
            action: "account_verification.result_applied",
            target: { kind: "account_verification", id: recorded.id },
            metadata: { mode: recorded.mode },
          });
        }
        recorded = applied;
      }
      signal?.throwIfAborted();
      return { verificationId: recorded.id, status: recorded.status };
    });
  }
  return { process };
}
