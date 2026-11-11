import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { lockActiveMerchantPaymentProviderAccount } from "../merchant-payment-provider-accounts/queries.js";
import { lockMerchantById } from "../merchants/queries.js";
import { lockPaymentById } from "../payments/queries.js";
import { lockWalletById } from "../wallets/queries.js";
import { refundColumns } from "./columns.js";
import { RefundError, RefundIdempotencyConflictError } from "./errors.js";
import { prepareRefundIntent } from "./intent.js";
import { findRefundById } from "./queries.js";
import type { RefundCommandResult, RequestRefundInput } from "./types.js";

// User-authorized reservation only. No gateway I/O or payment refund-counter
// mutation before an authenticated successful result. Roll back on any failure.
export async function requestRefund(
  trx: Transaction<Database>,
  input: RequestRefundInput,
): Promise<RefundCommandResult> {
  const intent = prepareRefundIntent(input);
  if (!(await lockMerchantById(trx, intent.merchant_id)))
    throw new RefundError("merchant_not_found");
  const previous = await trx
    .selectFrom("refunds")
    .select(["id", "request_hash"])
    .where("merchant_id", "=", intent.merchant_id)
    .where("mode", "=", intent.mode)
    .where("idempotency_key", "=", intent.idempotency_key)
    .executeTakeFirst();
  if (previous) {
    if (previous.request_hash !== intent.request_hash) throw new RefundIdempotencyConflictError();
    const refund = await findRefundById(trx, { ...intent, refund_id: previous.id });
    if (
      !refund ||
      refund.payment_id !== intent.payment_id ||
      refund.amount_minor !== intent.amount_minor ||
      refund.currency !== intent.currency
    )
      throw new RefundIdempotencyConflictError();
    return { refund, replayed: true };
  }
  const payment = await lockPaymentById(trx, intent);

  if (
    !payment ||
    !["succeeded", "partially_refunded"].includes(payment.status) ||
    payment.capture_transaction_id === null ||
    payment.wallet_id === null ||
    payment.merchant_payment_provider_account_id === null ||
    payment.provider_transaction_reference === null ||
    payment.currency !== intent.currency
  ) {
    throw new RefundError("payment_not_eligible");
  }

  const settled = await trx
    .selectFrom("settlement_lines")
    .innerJoin("settlements", "settlements.id", "settlement_lines.settlement_id")
    .select("settlement_lines.id")
    .where("settlement_lines.payment_id", "=", payment.id)
    .where("settlement_lines.matched", "=", true)
    .where("settlement_lines.amount_minor", "=", payment.amount_minor)
    .where(
      "settlement_lines.provider_transaction_reference",
      "=",
      payment.provider_transaction_reference,
    )
    .where("settlement_lines.posting_transaction_id", "is not", null)
    .where("settlements.request_hash", "is not", null)
    .where("settlements.merchant_id", "=", intent.merchant_id)
    .where("settlements.mode", "=", intent.mode)
    .where("settlements.payment_provider_id", "=", payment.payment_provider_id)
    .where("settlements.currency", "=", intent.currency)
    .where("settlements.wallet_id", "=", payment.wallet_id)
    .where(
      "settlements.merchant_payment_provider_account_id",
      "=",
      payment.merchant_payment_provider_account_id,
    )
    .executeTakeFirst();
  if (!settled) throw new RefundError("payment_not_eligible");
  const existing = await trx
    .selectFrom("refunds")
    .select(["request_hash", "amount_minor", "status"])
    .where("payment_id", "=", payment.id)
    .execute();
  if (existing.some((refund) => refund.request_hash === null))
    throw new RefundError("legacy_refunds_require_review");
  const committed = existing
    .filter((refund) => ["requested", "processing", "pending", "succeeded"].includes(refund.status))
    .reduce((sum, refund) => sum + refund.amount_minor, 0n);

  if (committed + intent.amount_minor > payment.amount_minor) {
    throw new RefundError("refund_amount_exceeded");
  }
  const scope = {
    ...intent,
    wallet_id: payment.wallet_id,
    payment_provider_id: payment.payment_provider_id,
  };
  const wallet = await lockWalletById(trx, scope);
  if (wallet?.status !== "active" || wallet.payment_provider_id !== payment.payment_provider_id)
    throw new RefundError("wallet_not_eligible");
  const merchantProviderAccount = await lockActiveMerchantPaymentProviderAccount(trx, scope);
  if (
    !merchantProviderAccount ||
    merchantProviderAccount.id !== payment.merchant_payment_provider_account_id
  )
    throw new RefundError("payment_provider_not_eligible");
  const accounts = await listWalletLedgerAccounts(trx, scope);
  const available = accounts.find((account) => account.type === "merchant_available");
  const reserved = accounts.find((account) => account.type === "merchant_reserved");
  if (!available || !reserved) throw new RefundError("account_configuration");
  const inserted = await trx
    .insertInto("refunds")
    .values({
      payment_id: payment.id,
      merchant_id: intent.merchant_id,
      mode: intent.mode,
      currency: intent.currency,
      payment_provider_id: payment.payment_provider_id,
      wallet_id: wallet.id,
      merchant_payment_provider_account_id: merchantProviderAccount.id,
      amount_minor: intent.amount_minor,
      reason: intent.reason_code,
      idempotency_key: intent.idempotency_key,
      request_hash: intent.request_hash,
      status: "requested",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const hold = await postLedgerTransaction(trx, {
    ...intent,
    type: "hold",
    refund_id: inserted.id,
    idempotency_key: `refund:${inserted.id}:reservation`,
    reason: "refund.requested",
    entries: [
      {
        account_id: available.id,
        direction: "debit",
        amount_minor: intent.amount_minor,
        currency: intent.currency,
      },
      {
        account_id: reserved.id,
        direction: "credit",
        amount_minor: intent.amount_minor,
        currency: intent.currency,
      },
    ],
  });
  const refund = await trx
    .updateTable("refunds")
    .set({ reservation_transaction_id: hold.transaction.id })
    .where("id", "=", inserted.id)
    .where("merchant_id", "=", intent.merchant_id)
    .where("mode", "=", intent.mode)
    .returning(refundColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: intent.merchant_id,
    actor: intent.actor,
    action: "refund.requested",
    target: { kind: "refund", id: refund.id },
    metadata: {
      mode: intent.mode,
      ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
    },
  });
  return { refund, replayed: false };
}
