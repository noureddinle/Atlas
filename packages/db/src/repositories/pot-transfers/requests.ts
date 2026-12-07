import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { findAccountRoute } from "../accounts/routes.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { LedgerPostingError } from "../ledger/errors.js";
import { postLedgerTransaction } from "../ledger/posting.js";
import { listWalletLedgerAccounts } from "../ledger-accounts/queries.js";
import { lockMerchantById } from "../merchants/queries.js";
import { findPotBalance } from "../pots/balances.js";
import { lockActiveProviderAccount } from "../provider-accounts/queries.js";
import { merchantMayOperate } from "../shared/validation.js";
import { findWalletBalance } from "../wallets/balances.js";
import { findWalletLimits } from "../wallets/limits.js";
import { findWalletById, lockWalletById } from "../wallets/queries.js";
import { potTransferColumns } from "./columns.js";
import { lockTransferPots, potIsTransferable } from "./context.js";
import { lockPotTransferSourceEarmark } from "./earmark.js";
import { PotTransferError, PotTransferIdempotencyConflictError } from "./errors.js";
import { preparePotTransferIntent } from "./intent.js";
import type { PotTransferCommandResult, RequestPotTransferInput } from "./types.js";

/**
 * Reserves the amount on the source account in the caller's transaction:
 * debit the source (Main available or pot ledger account), credit reserved.
 */
export async function requestPotTransfer(
  trx: Transaction<Database>,
  input: RequestPotTransferInput,
): Promise<PotTransferCommandResult> {
  const intent = preparePotTransferIntent(input);
  const merchant = await lockMerchantById(trx, intent.merchant_id);

  if (!merchant) throw new PotTransferError("merchant_not_found");

  const [source, destination] = await Promise.all([
    findAccountRoute(trx, {
      merchant_id: intent.merchant_id,
      account_id: intent.source_account_id,
    }),
    findAccountRoute(trx, {
      merchant_id: intent.merchant_id,
      account_id: intent.destination_account_id,
    }),
  ]);

  if (!source || !destination) throw new PotTransferError("account_not_found");

  const previous = await trx
    .selectFrom("pot_transfers")
    .select(potTransferColumns)
    .where("merchant_id", "=", intent.merchant_id)
    .where("idempotency_key", "=", intent.idempotency_key)
    .executeTakeFirst();

  if (previous) {
    if (
      previous.request_hash !== intent.request_hash ||
      previous.wallet_id !== source.wallet_id ||
      previous.source_pot_id !== source.pot_id ||
      previous.destination_pot_id !== destination.pot_id ||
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

  if (source.wallet_id !== destination.wallet_id) {
    throw new PotTransferError("route_not_supported");
  }
  if (source.pot_id === null && destination.pot_id === null) {
    throw new PotTransferError("route_not_supported");
  }
  if (intent.source_earmark_id !== null && source.pot_id !== null) {
    throw new PotTransferError("source_earmark_not_eligible");
  }

  const walletScope = {
    merchant_id: intent.merchant_id,
    wallet_id: source.wallet_id,
    currency: "MAD",
  };

  const routingWallet = await findWalletById(trx, walletScope);

  if (!routingWallet || routingWallet.payment_provider_id === null) {
    throw new PotTransferError("wallet_not_eligible");
  }

  const providerAccount = await lockActiveProviderAccount(trx, {
    merchant_id: intent.merchant_id,
    payment_provider_id: routingWallet.payment_provider_id,
  });

  if (!providerAccount) {
    throw new PotTransferError("payment_provider_not_eligible");
  }

  const wallet = await lockWalletById(trx, walletScope);

  if (
    wallet?.status !== "active" ||
    wallet.payment_provider_id !== providerAccount.payment_provider_id
  ) {
    throw new PotTransferError("wallet_not_eligible");
  }

  const pots = await lockTransferPots(trx, intent.merchant_id, {
    source_pot_id: source.pot_id,
    destination_pot_id: destination.pot_id,
  });

  for (const pot of [pots.source, pots.destination]) {
    if (pot !== null && !potIsTransferable(pot)) {
      throw new PotTransferError("pot_not_eligible");
    }
  }

  const limits = await findWalletLimits(trx, walletScope);

  if (!limits || limits.max_single_txn_minor <= 0n) {
    throw new PotTransferError("limits_invalid");
  }
  if (intent.amount_minor > limits.max_single_txn_minor) {
    throw new PotTransferError("single_transaction_limit");
  }

  const sourceEarmark = await lockPotTransferSourceEarmark(trx, intent, wallet);

  const accounts = await listWalletLedgerAccounts(trx, walletScope);
  const available = accounts.find((account) => account.type === "merchant_available");
  const reserved = accounts.find((account) => account.type === "merchant_reserved");

  if (!available || !reserved) {
    throw new PotTransferError("account_configuration");
  }

  let sourceLedgerAccountId: string;

  if (pots.source === null) {
    const walletBalance = await findWalletBalance(trx, walletScope);

    if (!walletBalance) {
      throw new PotTransferError("account_configuration");
    }
    if (intent.amount_minor > walletBalance.available_minor) {
      throw new LedgerPostingError("insufficient_balance");
    }

    const otherEarmarkedMinor = walletBalance.earmarked_minor - (sourceEarmark?.amount_minor ?? 0n);

    if (otherEarmarkedMinor < 0n) {
      throw new PotTransferError("account_configuration");
    }
    if (intent.amount_minor > walletBalance.available_minor - otherEarmarkedMinor) {
      throw new PotTransferError("earmarks_protected");
    }

    sourceLedgerAccountId = available.id;
  } else {
    const potBalance = await findPotBalance(trx, {
      merchant_id: intent.merchant_id,
      pot_id: pots.source.id,
    });

    if (!potBalance) throw new PotTransferError("account_configuration");
    if (intent.amount_minor > potBalance.available_minor) {
      throw new LedgerPostingError("insufficient_balance");
    }

    sourceLedgerAccountId = pots.source.ledger_account_id;
  }

  const inserted = await trx
    .insertInto("pot_transfers")
    .values({
      merchant_id: intent.merchant_id,
      wallet_id: wallet.id,
      source_pot_id: source.pot_id,
      destination_pot_id: destination.pot_id,
      source_earmark_id: intent.source_earmark_id,
      payment_provider_id: providerAccount.payment_provider_id,
      currency: wallet.currency,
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
        account_id: sourceLedgerAccountId,
        direction: "debit",
        amount_minor: intent.amount_minor,
        currency: wallet.currency,
      },
      {
        account_id: reserved.id,
        direction: "credit",
        amount_minor: intent.amount_minor,
        currency: wallet.currency,
      },
    ],
  });

  const transfer = await trx
    .updateTable("pot_transfers")
    .set({ reservation_transaction_id: reservation.transaction.id })
    .where("id", "=", inserted.id)
    .where("merchant_id", "=", intent.merchant_id)
    .returning(potTransferColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: intent.merchant_id,
    actor: intent.actor,
    action: "pot_transfer.requested",
    target: { kind: "pot_transfer", id: transfer.id },
    metadata: {
      ...(intent.request_id === undefined ? {} : { request_id: intent.request_id }),
      ...(input.chat_action === undefined ? {} : { chat_action: input.chat_action }),
    },
  });

  return { transfer, replayed: false };
}
