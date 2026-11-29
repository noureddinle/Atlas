import { accountsContract } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../merchants/access/index.js";

export { requireMerchantActor as requireAccountActor } from "../merchants/access/index.js";

/** Session-only: account policies grant no API-key permission. */
export function authorizeAccountWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  operation: "createPot" | "updatePot" | "closePot",
): Promise<void> {
  return authorizeMerchantWrite(trx, access, accountsContract[operation].config.access);
}

export async function authorizeAccountRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: "list" | "get" | "balance",
) {
  const access = requireMerchantActor(context);
  await authorizeMerchantRead(db, access, accountsContract[operation].config.access);
  return access.scope;
}
