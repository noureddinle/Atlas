import { type Kysely, sql } from "kysely";
import type { Database } from "../../client/types.js";
import { auditLogColumns } from "./columns.js";
import { normalizeAuditLogNames } from "./normalization.js";
import type { AuditLog, AuditLogPage, ListMerchantAuditLogsInput } from "./types.js";

export async function findMerchantAuditLogById(
  db: Kysely<Database>,
  merchantId: string,
  auditId: bigint,
): Promise<AuditLog | undefined> {
  const row = await db
    .selectFrom("audit_logs")
    .select(auditLogColumns)
    .where("merchant_id", "=", merchantId)
    .where("id", "=", auditId)
    .executeTakeFirst();

  return row === undefined ? undefined : normalizeAuditLogNames(row);
}

export async function listMerchantAuditLogs(
  db: Kysely<Database>,
  input: ListMerchantAuditLogsInput,
): Promise<AuditLogPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("Audit page limit must be between 1 and 100");
  }
  if (
    input.after_audit_id !== undefined &&
    (typeof input.after_audit_id !== "bigint" || input.after_audit_id <= 0n)
  ) {
    throw new RangeError("Audit cursor must be a positive bigint");
  }

  let query = db
    .selectFrom("audit_logs")
    .select(auditLogColumns)
    .where("merchant_id", "=", input.merchant_id)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);
  if (input.after_audit_id !== undefined) {
    query = query.where(sql<boolean>`
      (audit_logs.created_at, audit_logs.id) < (
        SELECT cursor.created_at, cursor.id FROM public.audit_logs AS cursor
        WHERE cursor.id = ${input.after_audit_id}
          AND cursor.merchant_id = ${input.merchant_id}::uuid
      )
    `);
  }

  const rows = await query.execute();
  const items = rows.slice(0, limit).map(normalizeAuditLogNames);
  return {
    items,
    next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null,
  };
}
