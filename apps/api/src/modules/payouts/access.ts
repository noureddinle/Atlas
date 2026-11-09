import { payoutsContract } from "@software/contract";
import type { DatabaseClient, DatabaseTransaction, PayoutScope } from "@software/db";
import {
  type AuthContext,
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../../middleware/index.js";

export { requireMerchantActor as requirePayoutActor } from "../../middleware/index.js";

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
