import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { auditLogColumns } from "./columns.js";
import type { AppendAuditLogInput, AuditLog } from "./types.js";
import {
  assertAuditAction,
  assertAuditIp,
  assertUuid,
  serializeAuditActor,
  serializeAuditMetadata,
  serializeAuditTarget,
} from "./validation.js";

// Append in the same transaction as the state change. Auth services decide
// the actor and merchant scope; neither comes from an untrusted request body.
export function appendAuditLog(
  trx: Transaction<Database>,
  input: AppendAuditLogInput,
): Promise<AuditLog> {
  assertAuditAction(input.action);
  if (input.merchant_id != null) assertUuid(input.merchant_id);
  if (input.ip != null) assertAuditIp(input.ip);

  return trx
    .insertInto("audit_logs")
    .values({
      merchant_id: input.merchant_id ?? null,
      actor: serializeAuditActor(input.actor),
      action: input.action,
      target: input.target == null ? null : serializeAuditTarget(input.target),
      ip: input.ip ?? null,
      data: serializeAuditMetadata(input.metadata),
      created_at: sql<Date>`statement_timestamp()`,
    })
    .returning(auditLogColumns)
    .executeTakeFirstOrThrow();
}
