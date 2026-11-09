import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockEligibleBankAccountForPayout } from "../accounts/eligibility.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { lockActiveMerchantPaymentProviderAccount } from "../merchant-payment-provider-accounts/queries.js";
import { lockMerchantById } from "../merchants/queries.js";
import { findLatestMerchantVerification } from "../verifications/identity/queries.js";
import { findWalletTierLimits } from "../wallets/limits.js";
import { lockWalletById } from "../wallets/queries.js";
import { payoutColumns } from "./columns.js";
import { PayoutError, PayoutIdempotencyConflictError } from "./errors.js";
import { preparePayoutIntent } from "./intent.js";
import { findPayoutById } from "./queries.js";
import type { PayoutCommandResult, RequestPayoutInput } from "./types.js";

const tierRank = { level_1: 1, level_2: 2, level_3: 3 } as const;

// Records a user-authorized request and reserves funds. Does not call a gateway
// or dispatch a transfer. Propagate failures to roll back the caller transaction.
export async function requestPayout(
  trx: Transaction<Database>,
  input: RequestPayoutInput,
): Promise<PayoutCommandResult> {
  const intent = preparePayoutIntent(input);
  if (!(await lockMerchantById(trx, intent.merchant_id)))
    throw new PayoutError("merchant_not_found");
  const previous = await trx
    .selectFrom("payouts")
    .select(["id", "request_hash"])
    .where("merchant_id", "=", intent.merchant_id)
    .where("mode", "=", intent.mode)
    .where("idempotency_key", "=", intent.idempotency_key)
    .executeTakeFirst();
  if (previous) {
    if (previous.request_hash !== intent.request_hash) throw new PayoutIdempotencyConflictError();
    const payout = await findPayoutById(trx, { ...intent, payout_id: previous.id });
    if (
      !payout ||
      payout.wallet_id !== intent.wallet_id ||
      payout.bank_account_id !== intent.bank_account_id ||
      payout.currency !== intent.currency ||
      payout.amount_minor !== intent.amount_minor ||
      payout.fee_minor !== intent.fee_minor
    ) {
      throw new PayoutIdempotencyConflictError();
    }
    return { payout, replayed: true };
  }

  const wallet = await lockWalletById(trx, { ...intent, wallet_id: intent.wallet_id });
  if (!wallet || wallet.status !== "active" || wallet.payment_provider_id === null)
    throw new PayoutError("wallet_not_eligible");
  const paymentProviderScope = { ...intent, payment_provider_id: wallet.payment_provider_id };
  const merchantProviderAccount = await lockActiveMerchantPaymentProviderAccount(
    trx,
    paymentProviderScope,
  );
  if (!merchantProviderAccount) throw new PayoutError("payment_provider_not_eligible");
  const identity = await findLatestMerchantVerification(trx, paymentProviderScope);
  if (
    !identity ||
    identity.status !== "verified" ||
    identity.level === null ||
    tierRank[identity.level] < tierRank[wallet.tier]
  ) {
    throw new PayoutError("verification_required");
  }
  const limits = await findWalletTierLimits(trx, wallet.tier);
  if (!limits || limits.max_single_txn_minor <= 0n) throw new PayoutError("limits_invalid");
  const total = intent.amount_minor + intent.fee_minor;
  if (total > limits.max_single_txn_minor) throw new PayoutError("single_transaction_limit");
  const bank = await lockEligibleBankAccountForPayout(trx, paymentProviderScope);
  if (!bank) throw new PayoutError("bank_not_eligible");
  const accounts = await listWalletLedgerAccounts(trx, { ...intent, wallet_id: wallet.id });
  const available = accounts.find((account) => account.type === "merchant_available");
  const reserved = accounts.find((account) => account.type === "merchant_reserved");
  if (!available || !reserved) throw new PayoutError("account_configuration");

  const inserted = await trx
    .insertInto("payouts")
    .values({
      merchant_id: intent.merchant_id,
      wallet_id: wallet.id,
      bank_account_id: bank.id,
      mode: intent.mode,
      currency: intent.currency,
      amount_minor: intent.amount_minor,
      fee_minor: intent.fee_minor,
      idempotency_key: intent.idempotency_key,
      request_hash: intent.request_hash,
      payment_provider_id: wallet.payment_provider_id,
      merchant_payment_provider_account_id: merchantProviderAccount.id,
      bank_verification_id: bank.bank_verification_id,
      status: "requested",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const reservation = await postLedgerTransaction(trx, {
    merchant_id: intent.merchant_id,
    mode: intent.mode,
    type: "payout_requested",
    payout_id: inserted.id,
    idempotency_key: `payout:${inserted.id}:reservation`,
    actor: intent.actor,
    reason: "payout.requested",
    ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
    entries: [
      {
        account_id: available.id,
        direction: "debit",
        amount_minor: total,
        currency: intent.currency,
      },
      {
        account_id: reserved.id,
        direction: "credit",
        amount_minor: total,
        currency: intent.currency,
      },
    ],
  });
  const payout = await trx
    .updateTable("payouts")
    .set({ reservation_transaction_id: reservation.transaction.id })
    .where("id", "=", inserted.id)
    .where("merchant_id", "=", intent.merchant_id)
    .where("mode", "=", intent.mode)
    .returning(payoutColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: intent.merchant_id,
    actor: intent.actor,
    action: "payout.requested",
    target: { kind: "payout", id: payout.id },
    metadata: {
      mode: intent.mode,
      verification_id: bank.bank_verification_id,
      ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
    },
  });
  return { payout, replayed: false };
}
