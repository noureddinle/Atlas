import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/index.js";
import { lockMerchantById } from "../merchants/index.js";
import {
  type BillingAuditInput,
  assertBillingAmount,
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
  ReleaseWalletEarmarksInput,
  UpdateEarmarkInput,
} from "./types.js";
import {
  normalizeCreateEarmark,
  normalizeEarmarkChanges,
  normalizeEarmarkTarget,
  normalizeEarmarkWalletTarget,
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

async function assertEarmarkNotConverting(
  trx: Transaction<Database>,
  earmark: Earmark,
): Promise<void> {
  const conversion = await trx
    .selectFrom("pot_transfers")
    .select("id")
    .where("merchant_id", "=", earmark.merchant_id)
    .where("wallet_id", "=", earmark.wallet_id)
    .where("currency", "=", earmark.currency)
    .where("source_earmark_id", "=", earmark.id)
    .where("status", "in", ["pending", "processing"])
    .executeTakeFirst();

  if (conversion) {
    throw new EarmarkError("earmark_converting");
  }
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

  await assertEarmarkNotConverting(trx, current);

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

  await assertEarmarkNotConverting(trx, current);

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

export async function releaseWalletEarmarks(
  trx: Transaction<Database>,
  input: ReleaseWalletEarmarksInput,
): Promise<Earmark[]> {
  const target = normalizeEarmarkWalletTarget(input);
  billingAuditContext(input);
  assertBillingAmount(input.amount_minor, "Earmark release amount");

  await lockMerchant(trx, target);
  const wallet = await lockWallet(trx, target);

  if (wallet.status !== "active") {
    throw new EarmarkError("wallet_not_eligible");
  }
  if (input.amount_minor === 0n) return [];

  const earmarks = await trx
    .selectFrom("earmarks")
    .select(earmarkColumns)
    .where("merchant_id", "=", target.merchant_id)
    .where("wallet_id", "=", wallet.id)
    .where("currency", "=", wallet.currency)
    .where("archived_at", "is", null)
    .where("amount_minor", ">", 0n)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom("pot_transfers as conversion")
            .select("conversion.id")
            .whereRef("conversion.source_earmark_id", "=", "earmarks.id")
            .whereRef("conversion.merchant_id", "=", "earmarks.merchant_id")
            .whereRef("conversion.wallet_id", "=", "earmarks.wallet_id")
            .whereRef("conversion.currency", "=", "earmarks.currency")
            .where("conversion.status", "in", ["pending", "processing"]),
        ),
      ),
    )
    .orderBy("created_at", "asc")
    .orderBy("id", "asc")
    .forUpdate()
    .execute();

  const total = earmarks.reduce((sum, earmark) => sum + earmark.amount_minor, 0n);
  if (input.amount_minor > total) {
    throw new RangeError("Earmark release exceeds the active earmarked amount");
  }

  let remaining = input.amount_minor;
  const changed: Earmark[] = [];

  for (const earmark of earmarks) {
    if (remaining === 0n) break;

    const reduction =
      remaining < earmark.amount_minor ? remaining : earmark.amount_minor;

    const updated = await updateEarmark(trx, {
      merchant_id: target.merchant_id,
      earmark_id: earmark.id,
      amount_minor: earmark.amount_minor - reduction,
      actor: input.actor,
      ...(input.request_id === undefined ? {} : { request_id: input.request_id }),
    });

    changed.push(updated);
    remaining -= reduction;
  }

  return changed;
}