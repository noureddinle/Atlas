import { payoutsContract } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction, PayoutScope } from "@atlas/db";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../merchants/access/index.js";

export { requireMerchantActor as requirePayoutActor } from "../merchants/access/index.js";

export function authorizePayoutWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  operation: "quote" | "request" | "cancel",
): Promise<void> {
  return authorizeMerchantWrite(trx, access, payoutsContract[operation].config.access);
}
export async function authorizePayoutRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: "list" | "get",
): Promise<PayoutScope> {
  const access = requireMerchantActor(context);
  await authorizeMerchantRead(db, access, payoutsContract[operation].config.access);
  return access.scope;
}
