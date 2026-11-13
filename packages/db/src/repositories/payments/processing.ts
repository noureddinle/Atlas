import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { lockInvoiceForCollection } from "../invoices/collection.js";
import { paymentColumns } from "./columns.js";
import { lockPaymentAcceptanceContext, lockPaymentLink } from "./eligibility.js";
import { PaymentError } from "./errors.js";
import { appendPaymentRequestEvent } from "./history.js";
import { preparePaymentClaim } from "./intent.js";
import { lockPaymentById } from "./queries.js";
import type { ClaimPaymentInput, Payment, PaymentClaimResult } from "./types.js";

function dispatchKey(payment: Payment): string {
  return `software:payment:${payment.mode}:${payment.id}`;
}

// Commit before calling the gateway. Replayed pending claims are recovery work,
// not permission to submit another charge blindly after an unknown outcome.
export async function claimPaymentForProcessing(
  trx: Transaction<Database>,
  input: ClaimPaymentInput,
): Promise<PaymentClaimResult> {
  const command = preparePaymentClaim(input);
  const existing = await lockPaymentById(trx, command);
  if (!existing) throw new PaymentError("payment_not_found");
  if (existing.wallet_id === null || existing.merchant_payment_provider_account_id === null)
    throw new PaymentError("legacy_metadata_missing");
  if (existing.status === "pending" && existing.pending_at !== null)
    return { payment: existing, claimed: false, provider_idempotency_key: dispatchKey(existing) };
  if (existing.status !== "created") throw new PaymentError("not_processable");
  if (existing.invoice_id !== null)
    await lockInvoiceForCollection(trx, {
      ...command,
      invoice_id: existing.invoice_id,
      amount_minor: existing.amount_minor,
      customer_id: existing.customer_id,
      currency: existing.currency,
      exclude_payment_id: existing.id,
    });
  const scope = {
    ...command,
    wallet_id: existing.wallet_id,
    currency: existing.currency,
    amount_minor: existing.amount_minor,
    payment_link_id: existing.payment_link_id,
  };
  const context = await lockPaymentAcceptanceContext(trx, scope);
  if (
    context.merchantProviderAccount.id !== existing.merchant_payment_provider_account_id ||
    context.merchantProviderAccount.payment_provider_id !== existing.payment_provider_id
  )
    throw new PaymentError("payment_provider_not_eligible");
  await lockPaymentLink(trx, scope);
  const payment = await trx
    .updateTable("payments")
    .set({ status: "pending" })
    .where("id", "=", existing.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .where("status", "=", "created")
    .returning(paymentColumns)
    .executeTakeFirstOrThrow()
    .catch((error: unknown) => {
      if (error !== null && typeof error === "object" && "constraint" in error) {
        switch (error.constraint) {
          case "payments_wallet_balance_limit":
            throw new PaymentError("wallet_balance_limit");
          case "payments_monthly_incoming_limit":
            throw new PaymentError("monthly_incoming_limit");
          case "payments_account_configuration":
            throw new PaymentError("account_configuration");
          case "payments_limits_invalid":
            throw new PaymentError("limits_invalid");
          case "payments_single_transaction_limit":
            throw new PaymentError("single_transaction_limit");
          case "payments_receivable_not_ready":
            throw new PaymentError("receivable_not_ready");
        }
      }
      throw error;
    });
  await appendPaymentRequestEvent(trx, payment, "created");
  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "payment.pending",
    target: { kind: "payment", id: payment.id },
    metadata: {
      mode: command.mode,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });
  return { payment, claimed: true, provider_idempotency_key: dispatchKey(payment) };
}
