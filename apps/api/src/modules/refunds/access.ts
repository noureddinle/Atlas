import { refundsContract } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction, RefundScope } from "@atlas/db";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../merchants/access/index.js";

export { requireMerchantActor as requireRefundActor } from "../merchants/access/index.js";

export function authorizeRefundWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  operation: "request" | "cancel",
): Promise<void> {
  return authorizeMerchantWrite(trx, access, refundsContract[operation].config.access);
}
export async function authorizeRefundRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: "list" | "get",
): Promise<RefundScope> {
  const access = requireMerchantActor(context);
  await authorizeMerchantRead(db, access, refundsContract[operation].config.access);
  return access.scope;
}
