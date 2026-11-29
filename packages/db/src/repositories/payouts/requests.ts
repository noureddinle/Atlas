import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { findAccountRoute } from "../accounts/routes.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { releaseWalletEarmarks } from "../earmarks/index.js";
import { LedgerPostingError } from "../ledger/errors.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { lockMerchantById } from "../merchants/queries.js";
import { findPotBalance } from "../pots/balances.js";
import { lockPotById } from "../pots/queries.js";
import { lockActiveProviderAccount } from "../provider-accounts/queries.js";
import { lockRecipientById } from "../recipients/queries.js";
import { merchantMayOperate } from "../shared/validation.js";
import { findLatestMerchantVerification } from "../verifications/identity/queries.js";
import { findWalletBalance } from "../wallets/balances.js";
import { findWalletTierLimits } from "../wallets/limits.js";
import { findWalletById, lockWalletById } from "../wallets/queries.js";
import { payoutColumns } from "./columns.js";
import { PayoutError, PayoutIdempotencyConflictError } from "./errors.js";
import { preparePayoutIntent } from "./intent.js";
import { findPayoutById } from "./queries.js";
import type { PayoutCommandResult, RequestPayoutInput } from "./types.js";

const tierRank = { level_1: 1, level_2: 2, level_3: 3 } as const;

/**
 * Reserves principal plus fee on the selected source account in one
 * transaction. Lock order: merchant, provider account, wallet, pot, recipient.
 */
export async function requestPayout(
  trx: Transaction<Database>,
  input: RequestPayoutInput,
): Promise<PayoutCommandResult> {
  const intent = preparePayoutIntent(input);
  const merchant = await lockMerchantById(trx, intent.merchant_id);
  if (!merchant) throw new PayoutError("merchant_not_found");

  const previous = await trx
    .selectFrom("payouts")
    .select(["id", "idempotency_key", "request_hash"])
    .where("merchant_id", "=", intent.merchant_id)
    .where("idempotency_key", "=", intent.idempotency_key)
    .executeTakeFirst();

  const route = await findAccountRoute(trx, {
    merchant_id: intent.merchant_id,
    account_id: intent.source_account_id,
  });

  if (previous) {
    if (previous.request_hash !== intent.request_hash) throw new PayoutIdempotencyConflictError();
    const payout = await findPayoutById(trx, { ...intent, payout_id: previous.id });
    if (
      !payout ||
      !route ||
      payout.wallet_id !== route.wallet_id ||
      payout.source_pot_id !== route.pot_id ||
      payout.recipient_id !== intent.recipient_id ||
      payout.currency !== intent.currency ||
      payout.amount_minor !== intent.amount_minor ||
      payout.fee_minor !== intent.fee_minor
    ) {
      throw new PayoutIdempotencyConflictError();
    }
    return { payout, replayed: true };
  }

  if (!route) throw new PayoutError("source_account_not_found");
  if (!merchantMayOperate(merchant)) throw new PayoutError("merchant_not_eligible");

  const walletTarget = {
    merchant_id: intent.merchant_id,
    wallet_id: route.wallet_id,
    currency: intent.currency,
  };
  const routingWallet = await findWalletById(trx, walletTarget);
  if (!routingWallet || routingWallet.payment_provider_id === null)
    throw new PayoutError("wallet_not_eligible");

  const paymentProviderScope = {
    merchant_id: intent.merchant_id,
    payment_provider_id: routingWallet.payment_provider_id,
  };
  const providerAccount = await lockActiveProviderAccount(trx, paymentProviderScope);
  if (!providerAccount) throw new PayoutError("payment_provider_not_eligible");

  const wallet = await lockWalletById(trx, walletTarget);
  if (
    wallet?.status !== "active" ||
    wallet.payment_provider_id !== providerAccount.payment_provider_id
  )
    throw new PayoutError("wallet_not_eligible");

  const pot =
    route.pot_id === null
      ? null
      : ((await lockPotById(trx, { merchant_id: intent.merchant_id, pot_id: route.pot_id })) ??
        undefined);
  if (pot === undefined || (pot !== null && pot.status !== "active"))
    throw new PayoutError("source_account_not_eligible");

  const identity = await findLatestMerchantVerification(trx, paymentProviderScope);
  if (
    identity?.status !== "verified" ||
    identity.level === null ||
    tierRank[identity.level] < tierRank[wallet.tier]
  ) {
    throw new PayoutError("verification_required");
  }
  const limits = await findWalletTierLimits(trx, wallet.tier);
  if (!limits || limits.max_single_txn_minor <= 0n) throw new PayoutError("limits_invalid");
  const total = intent.amount_minor + intent.fee_minor;
  if (total > limits.max_single_txn_minor) throw new PayoutError("single_transaction_limit");

  const recipient = await lockRecipientById(trx, {
    merchant_id: intent.merchant_id,
    recipient_id: intent.recipient_id,
  });
  if (!recipient) throw new PayoutError("recipient_not_found");
  if (recipient.recipient_status !== "active") throw new PayoutError("recipient_not_eligible");

  const accounts = await listWalletLedgerAccounts(trx, walletTarget);
  const available = accounts.find((account) => account.type === "merchant_available");
  const reserved = accounts.find((account) => account.type === "merchant_reserved");
  if (!available || !reserved) throw new PayoutError("account_configuration");

  let sourceLedgerAccountId: string;

  if (pot === null) {
    const balance = await findWalletBalance(trx, walletTarget);
    if (!balance) throw new PayoutError("account_configuration");
    if (total > balance.available_minor) throw new LedgerPostingError("insufficient_balance");

    // Earmarks are soft allocations of the Main account. Releasing reduces only
    // the shortfall, fee included, and never moves money from another account.
    if (total > balance.free_to_pay_out_minor) {
      if (!intent.release_earmarks) throw new PayoutError("earmarks_protected");

      await releaseWalletEarmarks(trx, {
        merchant_id: intent.merchant_id,
        wallet_id: wallet.id,
        amount_minor: total - balance.free_to_pay_out_minor,
        actor: intent.actor,
        ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
      });
    }

    sourceLedgerAccountId = available.id;
  } else {
    const balance = await findPotBalance(trx, {
      merchant_id: intent.merchant_id,
      pot_id: pot.id,
    });
    if (!balance) throw new PayoutError("account_configuration");
    if (total > balance.available_minor) throw new LedgerPostingError("insufficient_balance");

    sourceLedgerAccountId = pot.ledger_account_id;
  }

  const inserted = await trx
    .insertInto("payouts")
    .values({
      merchant_id: intent.merchant_id,
      wallet_id: wallet.id,
      source_pot_id: route.pot_id,
      recipient_id: recipient.id,
      currency: intent.currency,
      amount_minor: intent.amount_minor,
      fee_minor: intent.fee_minor,
      idempotency_key: intent.idempotency_key,
      request_hash: intent.request_hash,
      payment_provider_id: providerAccount.payment_provider_id,
      provider_account_id: providerAccount.id,
      status: "requested",
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const reservation = await postLedgerTransaction(trx, {
    merchant_id: intent.merchant_id,
    type: "payout_requested",
    payout_id: inserted.id,
    idempotency_key: `payout:${inserted.id}:reservation`,
    actor: intent.actor,
    reason: "payout.requested",
    ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
    entries: [
      {
        account_id: sourceLedgerAccountId,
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
    .returning(payoutColumns)
    .executeTakeFirstOrThrow();
  await appendAuditLog(trx, {
    merchant_id: intent.merchant_id,
    actor: intent.actor,
    action: "payout.requested",
    target: { kind: "payout", id: payout.id },
    metadata: {
      ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
    },
  });
  return { payout, replayed: false };
}
