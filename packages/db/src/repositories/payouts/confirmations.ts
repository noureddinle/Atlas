import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { reverseLedgerTransaction } from "../ledger/reversals.js";
import type { LedgerEntryInput } from "../ledger/types.js";
import { findPlatformLedgerAccount, listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { findPaymentProviderSafeguardAccount } from "../safeguarding-accounts/queries.js";
import { payoutColumns } from "./columns.js";
import { PayoutError, PayoutOutcomeConflictError } from "./errors.js";
import {
  assertManagedPayout,
  assertPayoutResult,
  payoutFailureCodes,
  preparePaymentProviderPayoutResult,
} from "./lifecycle.js";
import { lockPayoutById } from "./queries.js";
import type {
  ConfirmPayoutFailedInput,
  ConfirmPayoutPaidInput,
  PayoutCommandResult,
} from "./types.js";

// Authenticated, normalized gateway results only. Eligibility can change after
// dispatch: record the actual outcome even for frozen wallets/inactive payment providers.
export async function confirmPayoutPaid(
  trx: Transaction<Database>,
  input: ConfirmPayoutPaidInput,
): Promise<PayoutCommandResult> {
  const command = preparePaymentProviderPayoutResult(input);
  if (!(input.paid_at instanceof Date) || !Number.isFinite(input.paid_at.getTime()))
    throw new RangeError("Payment provider paid timestamp must be a valid Date");
  const paidAt = new Date(input.paid_at.getTime());
  const payout = await lockPayoutById(trx, command);
  if (!payout) throw new PayoutError("payout_not_found");
  assertManagedPayout(payout);
  assertPayoutResult(payout, command);
  if (payout.status === "paid") {
    if (payout.paid_at?.getTime() !== paidAt.getTime()) throw new PayoutOutcomeConflictError();
    return { payout, replayed: true };
  }
  if (payout.status === "failed" || payout.status === "canceled")
    throw new PayoutOutcomeConflictError();
  if (payout.status !== "processing" || payout.processing_started_at === null)
    throw new PayoutError("not_processable");
  const scope = {
    ...command,
    payment_provider_id: payout.payment_provider_id,
    wallet_id: payout.wallet_id,
    currency: payout.currency,
  };
  const accounts = await listWalletLedgerAccounts(trx, scope);
  const reserved = accounts.find((account) => account.type === "merchant_reserved");
  const safeguard = await findPaymentProviderSafeguardAccount(trx, scope);
  if (!reserved || !safeguard) throw new PayoutError("account_configuration");
  const entries: LedgerEntryInput[] = [
    {
      account_id: reserved.id,
      direction: "debit",
      amount_minor: payout.amount_minor + payout.fee_minor,
      currency: payout.currency,
    },
    {
      account_id: safeguard.id,
      direction: "credit",
      amount_minor: payout.amount_minor,
      currency: payout.currency,
    },
  ];
  if (payout.fee_minor > 0n) {
    const fees = await findPlatformLedgerAccount(trx, { ...scope, account_type: "fees_revenue" });
    if (
      !fees ||
      fees.normal_balance !== "credit" ||
      fees.allow_negative ||
      fees.wallet_id !== null ||
      fees.payment_provider_id !== null
    )
      throw new PayoutError("account_configuration");
    entries.push({
      account_id: fees.id,
      direction: "credit",
      amount_minor: payout.fee_minor,
      currency: payout.currency,
    });
  }
  const completion = await postLedgerTransaction(trx, {
    ...command,
    type: "payout_paid",
    payout_id: payout.id,
    idempotency_key: `payout:${payout.id}:paid`,
    reason: "payout.paid",
    entries,
    ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
  });
  const updated = await trx
    .updateTable("payouts")
    .set({
      status: "paid",
      provider_transfer_reference: command.provider_transfer_reference,
      paid_at: paidAt,
      completion_transaction_id: completion.transaction.id,
    })
    .where("id", "=", payout.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .returning(payoutColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "payout.paid",
    target: { kind: "payout", id: payout.id },
    metadata: {
      mode: command.mode,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });
  return { payout: updated, replayed: false };
}

// Definitive "will not pay" results only; timeout/unknown is not a failure code.
export async function confirmPayoutFailed(
  trx: Transaction<Database>,
  input: ConfirmPayoutFailedInput,
): Promise<PayoutCommandResult> {
  const command = preparePaymentProviderPayoutResult(input);
  const failureCode = input.failure_code;
  if (!payoutFailureCodes.some((code) => code === failureCode))
    throw new RangeError("Unknown definitive payout failure code");
  const payout = await lockPayoutById(trx, command);
  if (!payout) throw new PayoutError("payout_not_found");
  assertManagedPayout(payout);
  assertPayoutResult(payout, command);
  if (payout.status === "failed") {
    if (payout.failure_reason !== failureCode) throw new PayoutOutcomeConflictError();
    return { payout, replayed: true };
  }
  if (payout.status === "paid" || payout.status === "canceled")
    throw new PayoutOutcomeConflictError();
  if (payout.status !== "processing" || payout.processing_started_at === null)
    throw new PayoutError("not_processable");
  const release = await reverseLedgerTransaction(trx, {
    ...command,
    transaction_id: payout.reservation_transaction_id,
    idempotency_key: `payout:${payout.id}:failed`,
    reason: "payout.failed",
    ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
  });
  const updated = await trx
    .updateTable("payouts")
    .set({
      status: "failed",
      provider_transfer_reference: command.provider_transfer_reference,
      failure_reason: failureCode,
      completion_transaction_id: release.transaction.id,
    })
    .where("id", "=", payout.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("mode", "=", command.mode)
    .returning(payoutColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "payout.failed",
    target: { kind: "payout", id: payout.id },
    metadata: {
      mode: command.mode,
      reversal_of: payout.reservation_transaction_id,
      ...(command.request_id === undefined ? {} : { request_id: command.request_id }),
    },
  });
  return { payout: updated, replayed: false };
}
