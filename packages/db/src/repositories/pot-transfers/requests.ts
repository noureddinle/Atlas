import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { LedgerPostingError } from "../ledger/errors.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { lockMerchantById } from "../merchants/queries.js";
import { findPotBalance } from "../pots/balances.js";
import { findPotById, lockPotById } from "../pots/queries.js";
import { lockActiveProviderAccount } from "../provider-accounts/queries.js";
import { merchantMayOperate } from "../shared/validation.js";
import { findWalletBalance } from "../wallets/balances.js";
import { findWalletTierLimits } from "../wallets/limits.js";
import { lockWalletById } from "../wallets/queries.js";
import { potTransferColumns } from "./columns.js";
import {
  PotTransferError,
  PotTransferIdempotencyConflictError,
} from "./errors.js";
import { preparePotTransferIntent } from "./intent.js";
import { lockPotTransferSourceEarmark } from "./earmark.js";
import type {
  PotTransferCommandResult,
  RequestPotTransferInput,
} from "./types.js";

export async function requestPotTransfer(
  trx: Transaction<Database>,
  input: RequestPotTransferInput,
): Promise<PotTransferCommandResult> {
  const intent = preparePotTransferIntent(input);
  const merchant = await lockMerchantById(trx, intent.merchant_id);

  if (!merchant) throw new PotTransferError("merchant_not_found");

  const previous = await trx
    .selectFrom("pot_transfers")
    .select(potTransferColumns)
    .where("merchant_id", "=", intent.merchant_id)
    .where("idempotency_key", "=", intent.idempotency_key)
    .executeTakeFirst();

  if (previous) {
    if (
      previous.request_hash !== intent.request_hash ||
      previous.pot_id !== intent.pot_id ||
      previous.direction !== intent.direction ||
      previous.amount_minor !== intent.amount_minor ||
      previous.source_earmark_id !== intent.source_earmark_id
    ) {
      throw new PotTransferIdempotencyConflictError();
    }

    return { transfer: previous, replayed: true };
  }

  if (!merchantMayOperate(merchant)) {
    throw new PotTransferError("merchant_not_eligible");
  }

  const existingPot = await findPotById(trx, intent);
  if (!existingPot) throw new PotTransferError("pot_not_found");

  const providerAccount = await lockActiveProviderAccount(trx, {
    merchant_id: intent.merchant_id,
    payment_provider_id: existingPot.payment_provider_id,
  });

  if (!providerAccount) {
    throw new PotTransferError("payment_provider_not_eligible");
  }

  const walletScope = {
    merchant_id: intent.merchant_id,
    wallet_id: existingPot.wallet_id,
    currency: existingPot.currency,
  };

  const wallet = await lockWalletById(trx, walletScope);

  if (
    !wallet ||
    wallet.status !== "active" ||
    wallet.payment_provider_id !== providerAccount.payment_provider_id
  ) {
    throw new PotTransferError("wallet_not_eligible");
  }

  const pot = await lockPotById(trx, intent);

  if (!pot) throw new PotTransferError("pot_not_found");
  if (
    pot.status !== "active" ||
    pot.provider_pot_reference === null ||
    pot.opening_started_at === null
  ) {
    throw new PotTransferError("pot_not_eligible");
  }

  const limits = await findWalletTierLimits(trx, wallet.tier);

  if (!limits || limits.max_single_txn_minor <= 0n) {
    throw new PotTransferError("limits_invalid");
  }
  if (intent.amount_minor > limits.max_single_txn_minor) {
    throw new PotTransferError("single_transaction_limit");
  }

  const sourceEarmark = await lockPotTransferSourceEarmark(
    trx,
    intent,
    wallet,
  );

  const accounts = await listWalletLedgerAccounts(trx, walletScope);
  const available = accounts.find(
    (account) => account.type === "merchant_available",
  );
  const reserved = accounts.find(
    (account) => account.type === "merchant_reserved",
  );

  if (!available || !reserved) {
    throw new PotTransferError("account_configuration");
  }

  const potBalance = await findPotBalance(trx, intent);

  if (!potBalance) throw new PotTransferError("account_configuration");

  if (intent.direction === "in") {
    const walletBalance = await findWalletBalance(trx, walletScope);

    if (!walletBalance) {
      throw new PotTransferError("account_configuration");
    }
    if (intent.amount_minor > walletBalance.available_minor) {
      throw new LedgerPostingError("insufficient_balance");
    }
    const otherEarmarkedMinor =
      walletBalance.earmarked_minor - (sourceEarmark?.amount_minor ?? 0n);

    if (otherEarmarkedMinor < 0n) {
      throw new PotTransferError("account_configuration");
    }

    if (
      intent.amount_minor >
      walletBalance.available_minor - otherEarmarkedMinor
    ) {
      throw new PotTransferError("earmarks_protected");
    }
  } else if (intent.amount_minor > potBalance.available_minor) {
    throw new LedgerPostingError("insufficient_balance");
  }

  const inserted = await trx
    .insertInto("pot_transfers")
    .values({
      merchant_id: intent.merchant_id,
      pot_id: pot.id,
      wallet_id: wallet.id,
      source_earmark_id: intent.source_earmark_id,
      payment_provider_id: pot.payment_provider_id,
      currency: pot.currency,
      direction: intent.direction,
      amount_minor: intent.amount_minor,
      idempotency_key: intent.idempotency_key,
      request_hash: intent.request_hash,
      status: "pending",
    })
    .returning("id")
    .executeTakeFirstOrThrow();

  const reservation = await postLedgerTransaction(trx, {
    merchant_id: intent.merchant_id,
    type: "hold",
    pot_transfer_id: inserted.id,
    idempotency_key: `pot_transfer:${inserted.id}:reservation`,
    actor: intent.actor,
    reason: "pot_transfer.requested",
    ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
    entries: [
      {
        account_id:
          intent.direction === "in" ? available.id : pot.ledger_account_id,
        direction: "debit",
        amount_minor: intent.amount_minor,
        currency: pot.currency,
      },
      {
        account_id: reserved.id,
        direction: "credit",
        amount_minor: intent.amount_minor,
        currency: pot.currency,
      },
    ],
  });

  const transfer = await trx
    .updateTable("pot_transfers")
    .set({ reservation_transaction_id: reservation.transaction.id })
    .where("id", "=", inserted.id)
    .where("merchant_id", "=", intent.merchant_id)
    .where("pot_id", "=", pot.id)
    .returning(potTransferColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: intent.merchant_id,
    actor: intent.actor,
    action: "pot_transfer.requested",
    target: { kind: "pot_transfer", id: transfer.id },
    metadata:
      intent.request_id === undefined ? {} : { request_id: intent.request_id },
  });

  return { transfer, replayed: false };
}