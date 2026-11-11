import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { lockActiveMerchantPaymentProviderAccount } from "../merchant-payment-provider-accounts/queries.js";
import { findPaymentById } from "../payments/queries.js";
import { findPaymentProviderSafeguardBalance } from "../safeguarding-accounts/queries.js";
import { lockWalletById } from "../wallets/queries.js";
import { refundColumns } from "./columns.js";
import { RefundError, RefundOutcomeConflictError } from "./errors.js";
import { lockRefundById } from "./queries.js";
import type {
  RecordRefundSubmissionInput,
  RefundCommandResult,
  RefundProcessingInput,
  RefundProcessingResult,
} from "./types.js";
import {
  assertManagedRefund,
  assertRefundPayment,
  assertRefundReasonCode,
  assertRefundResult,
  prepareRefundProcessing,
  prepareRefundSubmission,
  refundProviderIdempotencyKey,
} from "./validation.js";

export async function claimRefundForProcessing(
  trx: Transaction<Database>,
  input: RefundProcessingInput,
): Promise<RefundProcessingResult> {
  const command = prepareRefundProcessing(input);
  const refund = await lockRefundById(trx, command);

  if (!refund) throw new RefundError("refund_not_found");
  assertManagedRefund(refund);

  if (!["requested", "processing", "pending"].includes(refund.status)) {
    throw new RefundError("not_processable");
  }

  const payment = await findPaymentById(trx, {
    ...command,
    payment_id: refund.payment_id,
  });
  assertRefundPayment(refund, payment);

  const intent = await trx
    .selectFrom("refunds")
    .select("reason")
    .where("id", "=", refund.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .where("payment_id", "=", refund.payment_id)
    .where("request_hash", "is not", null)
    .executeTakeFirst();

  if (!intent) throw new RefundError("legacy_metadata_missing");
  assertRefundReasonCode(intent.reason);

  const dispatch = {
    provider_idempotency_key: refundProviderIdempotencyKey(refund),
    provider_transaction_reference: payment.provider_transaction_reference,
    reason_code: intent.reason,
  };

  if (refund.status === "processing" || refund.status === "pending") {
    if (refund.processing_started_at === null) {
      throw new RefundError("legacy_metadata_missing");
    }
    return { refund, claimed: false, ...dispatch };
  }

  const scope = {
    ...command,
    wallet_id: refund.wallet_id,
    payment_provider_id: refund.payment_provider_id,
    currency: refund.currency,
  };

  const wallet = await lockWalletById(trx, scope);
  if (wallet?.status !== "active" || wallet.payment_provider_id !== refund.payment_provider_id) {
    throw new RefundError("wallet_not_eligible");
  }

  const providerAccount = await lockActiveMerchantPaymentProviderAccount(trx, scope);
  if (!providerAccount || providerAccount.id !== refund.merchant_payment_provider_account_id) {
    throw new RefundError("payment_provider_not_eligible");
  }

  const safeguard = await findPaymentProviderSafeguardBalance(trx, scope);
  if (!safeguard || safeguard.balance_minor < refund.amount_minor) {
    throw new RefundError("safeguard_not_ready");
  }

  const claimed = await trx
    .updateTable("refunds")
    .set({ status: "processing" })
    .where("id", "=", refund.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .where("status", "=", "requested")
    .returning(refundColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "refund.processing",
    target: { kind: "refund", id: refund.id },
    metadata: {
      mode: command.mode,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });

  return { refund: claimed, claimed: true, ...dispatch };
}

export async function recordRefundSubmission(
  trx: Transaction<Database>,
  input: RecordRefundSubmissionInput,
): Promise<RefundCommandResult> {
  const command = prepareRefundSubmission(input);
  const refund = await lockRefundById(trx, command);

  if (!refund) throw new RefundError("refund_not_found");
  assertManagedRefund(refund);

  const payment = await findPaymentById(trx, {
    ...command,
    payment_id: refund.payment_id,
  });
  assertRefundPayment(refund, payment);
  assertRefundResult(refund, payment, command);

  // A delayed acknowledgement must preserve an already recorded outcome.
  if (
    refund.provider_refund_reference === command.provider_refund_reference &&
    ["pending", "succeeded", "failed"].includes(refund.status)
  ) {
    return { refund, replayed: true };
  }

  if (["succeeded", "failed", "canceled"].includes(refund.status)) {
    throw new RefundOutcomeConflictError();
  }

  if (refund.status !== "processing" || refund.processing_started_at === null) {
    throw new RefundError("not_processable");
  }

  const updated = await trx
    .updateTable("refunds")
    .set({
      status: "pending",
      provider_refund_reference: command.provider_refund_reference,
    })
    .where("id", "=", refund.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .where("status", "=", "processing")
    .returning(refundColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "refund.submitted",
    target: { kind: "refund", id: refund.id },
    metadata: {
      mode: command.mode,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });

  return { refund: updated, replayed: false };
}
