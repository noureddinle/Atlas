import { webhooksContract } from "@software/contract";
import type { DatabaseClient, DatabaseTransaction } from "@software/db";
import {
  type AuthContext,
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../../middleware/index.js";

export { requireMerchantActor as requireWebhookActor } from "../../middleware/index.js";
export function authorizeWebhookWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  operation: "create" | "update" | "remove" | "rotateSecret" | "retry",
): Promise<void> {
  return authorizeMerchantWrite(trx, access, webhooksContract[operation].config.access);
}
export async function requireWebhookAccess(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: keyof typeof webhooksContract,
): Promise<MerchantActor> {
  const access = requireMerchantActor(context);
  await authorizeMerchantRead(db, access, webhooksContract[operation].config.access);
  return access;
}
