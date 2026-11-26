import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { normalizeLedgerActor } from "../ledger/validation.js";
import { lockMerchantById } from "../merchants/queries.js";
import { lockActiveProviderAccount } from "../provider-accounts/queries.js";
import { billingUuid } from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { lockWalletById } from "../wallets/queries.js";
import { findPotBalance } from "./balances.js";
import { potColumns } from "./columns.js";
import { PotError } from "./errors.js";
import { findPotById, lockPotById } from "./queries.js";
import { normalizePotTarget } from "./validation.js";
import {
  assertPotOpeningResult,
  preparePotOpeningSubmission,
} from "./lifecycle.js";
import type {
  PotCommandResult,
  PotOpeningInput,
  PotOpeningResult,
  RecordPotOpeningSubmissionInput,
} from "./types.js";

export async function claimPotForOpening(
  trx: Transaction<Database>,
  input: PotOpeningInput,
): Promise<PotOpeningResult> {
  const target = normalizePotTarget(input);
  const actor = normalizeLedgerActor(input.actor);
  const requestId =
    input.request_id === undefined ? undefined : billingUuid(input.request_id);
  const providerKey = `software:pot:${target.pot_id}:opening`;

  const merchant = await lockMerchantById(trx, target.merchant_id);
  if (!merchant) throw new PotError("merchant_not_found");

  const existing = await findPotById(trx, target);
  if (!existing) throw new PotError("pot_not_found");
  if (existing.status !== "opening") throw new PotError("not_openable");

  if (existing.opening_started_at !== null) {
    return {
      pot: existing,
      claimed: false,
      provider_idempotency_key: providerKey,
    };
  }

  if (!merchantMayOperate(merchant)) {
    throw new PotError("merchant_not_eligible");
  }

  const providerAccount = await lockActiveProviderAccount(trx, {
    merchant_id: target.merchant_id,
    payment_provider_id: existing.payment_provider_id,
  });

  if (!providerAccount) {
    throw new PotError("payment_provider_not_eligible");
  }

  const wallet = await lockWalletById(trx, {
    merchant_id: target.merchant_id,
    wallet_id: existing.wallet_id,
    currency: existing.currency,
  });

  if (!wallet) throw new PotError("wallet_not_found");
  if (
    wallet.status !== "active" ||
    wallet.payment_provider_id !== providerAccount.payment_provider_id
  ) {
    throw new PotError("wallet_not_eligible");
  }

  const current = await lockPotById(trx, target);
  if (!current) throw new PotError("pot_not_found");
  if (current.status !== "opening") throw new PotError("not_openable");

  if (current.opening_started_at !== null) {
    return {
      pot: current,
      claimed: false,
      provider_idempotency_key: providerKey,
    };
  }

  const balance = await findPotBalance(trx, target);

  if (
    !balance ||
    balance.available_minor !== 0n ||
    balance.reserved_minor !== 0n
  ) {
    throw new PotError("account_configuration");
  }

  const pot = await trx
    .updateTable("pots")
    .set({ opening_started_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", current.id)
    .where("merchant_id", "=", target.merchant_id)
    .where("status", "=", "opening")
    .where("opening_started_at", "is", null)
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: target.merchant_id,
    actor,
    action: "pot.opening",
    target: { kind: "pot", id: pot.id },
    metadata: requestId === undefined ? {} : { request_id: requestId },
  });

  return {
    pot,
    claimed: true,
    provider_idempotency_key: providerKey,
  };
}

export async function recordPotOpeningSubmission(
  trx: Transaction<Database>,
  input: RecordPotOpeningSubmissionInput,
): Promise<PotCommandResult> {
  const command = preparePotOpeningSubmission(input);

  if (!(await lockMerchantById(trx, command.merchant_id))) {
    throw new PotError("merchant_not_found");
  }

  const preview = await findPotById(trx, command);
  if (!preview) throw new PotError("pot_not_found");

  const wallet = await lockWalletById(trx, {
    merchant_id: command.merchant_id,
    wallet_id: preview.wallet_id,
    currency: preview.currency,
  });

  if (!wallet) throw new PotError("account_configuration");

  const current = await lockPotById(trx, command);
  if (!current) throw new PotError("pot_not_found");

  assertPotOpeningResult(current, command);

  if (
    current.opening_started_at !== null &&
    current.provider_pot_reference === command.provider_pot_reference
  ) {
    return { pot: current, replayed: true };
  }

  if (current.status !== "opening" || current.opening_started_at === null) {
    throw new PotError("not_confirmable");
  }

  const pot = await trx
    .updateTable("pots")
    .set({ provider_pot_reference: command.provider_pot_reference })
    .where("id", "=", current.id)
    .where("merchant_id", "=", command.merchant_id)
    .where("status", "=", "opening")
    .where("opening_started_at", "is not", null)
    .where("provider_pot_reference", "is", null)
    .returning(potColumns)
    .executeTakeFirstOrThrow();

  await appendAuditLog(trx, {
    merchant_id: command.merchant_id,
    actor: command.actor,
    action: "pot.submitted",
    target: { kind: "pot", id: pot.id },
    metadata:
      command.request_id === undefined ? {} : { request_id: command.request_id },
  });

  return { pot, replayed: false };
}