import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/index.js";
import { lockMerchantById } from "../merchants/index.js";
import {
  type BillingAuditInput,
  billingAuditContext,
} from "../shared/billing.js";
import { merchantMayOperate } from "../shared/validation.js";
import { lockWalletById, type Wallet } from "../wallets/index.js";
import { earmarkColumns } from "./columns.js";
import { EarmarkError } from "./errors.js";
import { appendEarmarkEvent } from "./history.js";
import { findEarmarkById, lockEarmarkById } from "./queries.js";
import type {
  ArchiveEarmarkInput,
  CreateEarmarkInput,
  Earmark,
  EarmarkEventType,
  EarmarkScope,
  EarmarkTarget,
  EarmarkWalletTarget,
  UpdateEarmarkInput,
} from "./types.js";
import {
  normalizeCreateEarmark,
  normalizeEarmarkChanges,
  normalizeEarmarkTarget,
} from "./validation.js";

async function lockMerchant(
  trx: Transaction<Database>,
  scope: EarmarkScope,
): Promise<void> {
  const merchant = await lockMerchantById(trx, scope.merchant_id);

  if (!merchant) throw new EarmarkError("merchant_not_found");
  if (!merchantMayOperate(merchant)) {
    throw new EarmarkError("merchant_not_eligible");
  }
}

async function lockWallet(
  trx: Transaction<Database>,
  target: EarmarkWalletTarget,
): Promise<Wallet> {
  const wallet = await lockWalletById(trx, {
    merchant_id: target.merchant_id,
    wallet_id: target.wallet_id,
    currency: "MAD",
  });

  if (!wallet) throw new EarmarkError("wallet_not_found");
  return wallet;
}

async function lockTarget(
  trx: Transaction<Database>,
  target: EarmarkTarget,
) {
  await lockMerchant(trx, target);

  const existing = await findEarmarkById(trx, target);
  if (!existing) throw new EarmarkError("earmark_not_found");

  const wallet = await lockWallet(trx, {
    merchant_id: target.merchant_id,
    wallet_id: existing.wallet_id,
  });

  const earmark = await lockEarmarkById(trx, target);
  if (!earmark) throw new EarmarkError("earmark_not_found");

  return { earmark, wallet };
}

async function recordChange(
  trx: Transaction<Database>,
  earmark: Earmark,
  eventType: EarmarkEventType,
  input: BillingAuditInput,
): Promise<void> {
  const context = billingAuditContext(input);

  await appendEarmarkEvent(trx, earmark, eventType, context.actor);
  await appendAuditLog(trx, {
    merchant_id: earmark.merchant_id,
    actor: context.actor,
    action: `earmark.${eventType}`,
    target: { kind: "earmark", id: earmark.id },
    metadata: context.metadata,
  });
}

export async function createEarmark(
  trx: Transaction<Database>,
  input: CreateEarmarkInput,
): Promise<Earmark> {
  const values = normalizeCreateEarmark(input);

  await lockMerchant(trx, values);
  const wallet = await lockWallet(trx, values);

  if (wallet.status !== "active") {
    throw new EarmarkError("wallet_not_eligible");
  }

  const earmark = await trx
    .insertInto("earmarks")
    .values({
      ...values,
      currency: "MAD",
      archived_at: null,
    })
    .returning(earmarkColumns)
    .executeTakeFirstOrThrow();

  await recordChange(trx, earmark, "created", input);
  return earmark;
}

export async function updateEarmark(
  trx: Transaction<Database>,
  input: UpdateEarmarkInput,
): Promise<Earmark> {
  const target = normalizeEarmarkTarget(input);
  const changes = normalizeEarmarkChanges(input);
  const { earmark: current, wallet } = await lockTarget(trx, target);

  const changed =
    (changes.name !== undefined && changes.name !== current.name) ||
    (changes.amount_minor !== undefined &&
      changes.amount_minor !== current.amount_minor) ||
    (changes.target_amount_minor !== undefined &&
      changes.target_amount_minor !== current.target_amount_minor);

  if (!changed) return current;

  if (current.archived_at !== null) {
    throw new EarmarkError("earmark_archived");
  }
  if (wallet.status !== "active") {
    throw new EarmarkError("wallet_not_eligible");
  }

  const earmark = await trx
    .updateTable("earmarks")
    .set(changes)
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.earmark_id)
    .returning(earmarkColumns)
    .executeTakeFirstOrThrow();

  await recordChange(trx, earmark, "updated", input);
  return earmark;
}

export async function archiveEarmark(
  trx: Transaction<Database>,
  input: ArchiveEarmarkInput,
): Promise<Earmark> {
  const target = normalizeEarmarkTarget(input);
  billingAuditContext(input);

  const { earmark: current } = await lockTarget(trx, target);
  if (current.archived_at !== null) return current;

  const earmark = await trx
    .updateTable("earmarks")
    .set({ archived_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", target.merchant_id)
    .where("id", "=", target.earmark_id)
    .returning(earmarkColumns)
    .executeTakeFirstOrThrow();

  await recordChange(trx, earmark, "archived", input);
  return earmark;
}