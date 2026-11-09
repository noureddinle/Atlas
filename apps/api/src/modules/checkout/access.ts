import { checkoutContract } from "@software/contract";
import type { CheckoutScope, DatabaseClient, DatabaseTransaction } from "@software/db";
import {
  type AuthContext,
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../../middleware/index.js";

export { requireMerchantActor as requireActor } from "../../middleware/index.js";

export function authorizeWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  operation: "create" | "expire",
): Promise<void> {
  return authorizeMerchantWrite(trx, access, checkoutContract[operation].config.access);
}
export async function authorizeRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: "list" | "get",
): Promise<CheckoutScope> {
  const access = requireMerchantActor(context);
  await authorizeMerchantRead(db, access, checkoutContract[operation].config.access);
  return access.scope;
}
