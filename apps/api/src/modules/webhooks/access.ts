import { webhooksContract } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../merchants/access/index.js";

export { requireMerchantActor as requireWebhookActor } from "../merchants/access/index.js";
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
