import { randomUUID } from "node:crypto";
import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { lockMerchantById } from "../merchants/queries.js";
import { lockActiveProviderAccount } from "../provider-accounts/queries.js";
import { billingAuditContext } from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { findWalletById, lockWalletById } from "../wallets/queries.js";
import { findPotBalance } from "./balances.js";
import { potColumns } from "./columns.js";
import { PotError } from "./errors.js";
import { findPotById, lockPotById } from "./queries.js";
import type {
  ClosePotInput,
  ClosePotResult,
  CreatePotInput,
  Pot,
  UpdatePotInput,
} from "./types.js";
import { normalizeCreatePot, normalizePotChanges, normalizePotTarget } from "./validation.js";

export async function createPot(trx: Transaction<Database>, input: CreatePotInput): Promise<Pot> {
  const values = normalizeCreatePot(input);
  const audit = billingAuditContext(input);

  const merchant = await lockMerchantById(trx, values.merchant_id);

  if (!merchant) throw new PotError("merchant_not_found");
  if (!merchantMayOperate(merchant)) {
    throw new PotError("merchant_not_eligible");
  }

  const walletTarget = {
    merchant_id: values.merchant_id,
    wallet_id: values.wallet_id,
    currency: "MAD",
  };

  const routingWallet = await findWalletById(trx, walletTarget);

  if (!routingWallet) throw new PotError("wallet_not_found");
  if (routingWallet.payment_provider_id === null) {
    throw new PotError("wallet_not_eligible");
  }

  const providerAccount = await lockActiveProviderAccount(trx, {
    merchant_id: values.merchant_id,
    payment_provider_id: routingWallet.payment_provider_id,
  });

  if (!providerAccount) {
    throw new PotError("payment_provider_not_eligible");
  }

  const wallet = await lockWalletById(trx, walletTarget);

  if (!wallet) throw new PotError("wallet_not_found");
  if (
    wallet.status !== "active" ||
    wallet.payment_provider_id !== providerAccount.payment_provider_id
  ) {
    throw new PotError("wallet_not_eligible");
  }

  const potId = randomUUID();

  const account = await trx
    .insertInto("ledger_accounts")
    .values({
      code: `pot:${potId}`,
      type: "merchant_pot",
      wallet_id: wallet.id,
      currency: wallet.currency,
      normal_balance: "credit",
      allow_negative: false,
      payment_provider_id: null,
    })
    .returning("id")
    .executeTakeFirstOrThrow();

  await trx
    .insertInto("account_balances")
    .values({
      account_id: account.id,
      balance_minor: 0n,
    })
    .execute();

  const pot = await trx
    .insertInto("pots")
    .values({
      ...values,
      id: potId,
      ledger_account_id: account.id,
      payment_provider_id: providerAccount.payment_provider_id,
      currency: wallet.currency,
      status: "opening",
    })
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: pot.merchant_id,
    actor: audit.actor,
    action: "pot.created",
    target: { kind: "pot", id: pot.id },
    metadata: audit.metadata,
  });

  return pot;
}

export async function updatePot(trx: Transaction<Database>, input: UpdatePotInput): Promise<Pot> {
  const target = normalizePotTarget(input);
  const changes = normalizePotChanges(input);
  const audit = billingAuditContext(input);

  const merchant = await lockMerchantById(trx, target.merchant_id);

  if (!merchant) throw new PotError("merchant_not_found");
  if (!merchantMayOperate(merchant)) {
    throw new PotError("merchant_not_eligible");
  }

  const existing = await findPotById(trx, target);
  if (!existing) throw new PotError("pot_not_found");

  const wallet = await lockWalletById(trx, {
    merchant_id: target.merchant_id,
    wallet_id: existing.wallet_id,
    currency: existing.currency,
  });

  if (!wallet) throw new PotError("wallet_not_found");

  const current = await lockPotById(trx, target);
  if (!current) throw new PotError("pot_not_found");

  const changed =
    (changes.name !== undefined && changes.name !== current.name) ||
    (changes.target_amount_minor !== undefined &&
      changes.target_amount_minor !== current.target_amount_minor);

  if (!changed) return current;

  if (current.status === "closed") {
    throw new PotError("pot_closed");
  }
  if (wallet.status !== "active") {
    throw new PotError("wallet_not_eligible");
  }

  const pot = await trx
    .updateTable("pots")
    .set(changes)
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.pot_id)
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: pot.merchant_id,
    actor: audit.actor,
    action: "pot.updated",
    target: { kind: "pot", id: pot.id },
    metadata: audit.metadata,
  });

  return pot;
}

/**
 * Closing needs a zero balance and no unfinished transfers or payouts. An
 * active pot then waits for a provider-confirmed closure; a pot whose opening
 * failed never existed at the partner and closes immediately.
 */
export async function closePot(
  trx: Transaction<Database>,
  input: ClosePotInput,
): Promise<ClosePotResult> {
  const target = normalizePotTarget(input);
  const audit = billingAuditContext(input);

  const merchant = await lockMerchantById(trx, target.merchant_id);

  if (!merchant) throw new PotError("merchant_not_found");
  if (!merchantMayOperate(merchant)) {
    throw new PotError("merchant_not_eligible");
  }

  const existing = await findPotById(trx, target);
  if (!existing) throw new PotError("pot_not_found");

  const wallet = await lockWalletById(trx, {
    merchant_id: target.merchant_id,
    wallet_id: existing.wallet_id,
    currency: existing.currency,
  });

  if (!wallet) throw new PotError("wallet_not_found");

  const current = await lockPotById(trx, target);

  if (!current) throw new PotError("pot_not_found");
  if (current.status === "closed" || current.status === "closing") {
    return { pot: current, replayed: true, closure_requested: false };
  }

  if (current.status !== "active" && current.status !== "failed") {
    throw new PotError("pot_not_closable");
  }

  await assertPotSettled(trx, current);

  const pot = await trx
    .updateTable("pots")
    .set({ status: current.status === "active" ? "closing" : "closed" })
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.pot_id)
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: pot.merchant_id,
    actor: audit.actor,
    action: pot.status === "closed" ? "pot.closed" : "pot.closing",
    target: { kind: "pot", id: pot.id },
    metadata: audit.metadata,
  });

  return { pot, replayed: false, closure_requested: pot.status === "closing" };
}

/** Rejects closure while money is held for, or sits in, the pot. */
export async function assertPotSettled(trx: Transaction<Database>, pot: Pot): Promise<void> {
  const target = { merchant_id: pot.merchant_id, pot_id: pot.id };

  const unfinishedTransfer = await trx
    .selectFrom("pot_transfers")
    .select("id")
    .where("merchant_id", "=", pot.merchant_id)
    .where((eb) => eb.or([eb("source_pot_id", "=", pot.id), eb("destination_pot_id", "=", pot.id)]))
    .where("status", "in", ["pending", "processing"])
    .limit(1)
    .executeTakeFirst();

  const unfinishedPayout = await trx
    .selectFrom("payouts")
    .select("id")
    .where("merchant_id", "=", pot.merchant_id)
    .where("source_pot_id", "=", pot.id)
    .where("status", "in", ["requested", "processing"])
    .limit(1)
    .executeTakeFirst();

  if (unfinishedTransfer || unfinishedPayout) {
    throw new PotError("unfinished_transfers");
  }

  const balance = await findPotBalance(trx, target);

  if (!balance) throw new PotError("pot_not_found");
  if (balance.available_minor !== 0n || balance.reserved_minor !== 0n) {
    throw new PotError("pot_not_empty");
  }
}
