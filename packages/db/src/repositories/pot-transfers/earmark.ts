import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { appendAuditLog } from "../audit-logs/commands.js";
import { earmarkColumns } from "../earmarks/columns.js";
import { appendEarmarkEvent } from "../earmarks/history.js";
import { lockEarmarkById } from "../earmarks/queries.js";
import type { Earmark } from "../earmarks/types.js";
import { type BillingAuditInput, billingAuditContext } from "../shared/billing.js";
import type { Wallet } from "../wallets/types.js";
import { PotTransferError } from "./errors.js";
import type { preparePotTransferIntent } from "./intent.js";
import type { PotTransfer } from "./types.js";

export async function lockPotTransferSourceEarmark(
  trx: Transaction<Database>,
  intent: ReturnType<typeof preparePotTransferIntent>,
  wallet: Wallet,
): Promise<Earmark | null> {
  if (intent.source_earmark_id === null) return null;

  const source = await lockEarmarkById(trx, {
    merchant_id: intent.merchant_id,
    earmark_id: intent.source_earmark_id,
  });

  if (!source) {
    throw new PotTransferError("source_earmark_not_found");
  }

  if (
    source.merchant_id !== wallet.merchant_id ||
    source.wallet_id !== wallet.id ||
    source.currency !== wallet.currency
  ) {
    throw new PotTransferError("source_earmark_not_eligible");
  }

  const existing = await trx
    .selectFrom("pot_transfers")
    .select("id")
    .where("merchant_id", "=", intent.merchant_id)
    .where("source_earmark_id", "=", source.id)
    .where("status", "in", ["pending", "processing", "succeeded"])
    .executeTakeFirst();

  if (existing) {
    throw new PotTransferError("source_earmark_in_use");
  }

  if (source.archived_at !== null || source.amount_minor !== intent.amount_minor) {
    throw new PotTransferError("source_earmark_not_eligible");
  }

  return source;
}

export async function archivePotTransferSourceEarmark(
  trx: Transaction<Database>,
  transfer: PotTransfer,
  input: BillingAuditInput,
): Promise<Earmark | null> {
  if (transfer.source_earmark_id === null) return null;

  if (
    transfer.status !== "succeeded" ||
    transfer.source_pot_id !== null ||
    transfer.destination_pot_id === null ||
    transfer.reservation_transaction_id === null ||
    transfer.completion_transaction_id === null
  ) {
    throw new PotTransferError("account_configuration");
  }

  const context = billingAuditContext(input);

  const source = await lockEarmarkById(trx, {
    merchant_id: transfer.merchant_id,
    earmark_id: transfer.source_earmark_id,
  });

  if (
    !source ||
    source.wallet_id !== transfer.wallet_id ||
    source.currency !== transfer.currency ||
    source.amount_minor !== transfer.amount_minor
  ) {
    throw new PotTransferError("account_configuration");
  }

  if (source.archived_at !== null) return source;

  const earmark = await trx
    .updateTable("earmarks")
    .set({ archived_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", transfer.merchant_id)
    .where("id", "=", source.id)
    .where("archived_at", "is", null)
    .returning(earmarkColumns)
    .executeTakeFirstOrThrow();

  await appendEarmarkEvent(trx, earmark, "archived", context.actor);
  await appendAuditLog(trx, {
    merchant_id: earmark.merchant_id,
    actor: context.actor,
    action: "earmark.archived",
    target: { kind: "earmark", id: earmark.id },
    metadata: context.metadata,
  });

  return earmark;
}
