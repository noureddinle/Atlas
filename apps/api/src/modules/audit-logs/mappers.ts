import {
  type MerchantAuditLog,
  MerchantAuditLogSchema,
} from "@software/contract";
import type { AuditLog } from "@software/db";

export function toMerchantAuditLogDto(
  log: AuditLog,
): MerchantAuditLog {
  return MerchantAuditLogSchema.parse({
    id: log.id.toString(),
    merchantId: log.merchant_id,
    action: log.action,
    actorKind: log.actor.split(":", 1)[0],
    createdAt: log.created_at.toISOString(),
  });
}