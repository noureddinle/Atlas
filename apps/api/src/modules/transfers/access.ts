import { transfersContract } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction } from "@atlas/db";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../merchants/access/index.js";

export { requireMerchantActor as requireTransferActor } from "../merchants/access/index.js";

/** Session-only: these policies grant no API-key permission. */
export function authorizeTransferWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  operation: "create" | "cancel",
): Promise<void> {
  return authorizeMerchantWrite(trx, access, transfersContract[operation].config.access);
}

export async function authorizeTransferRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: "list" | "get",
) {
  const access = requireMerchantActor(context);
  await authorizeMerchantRead(db, access, transfersContract[operation].config.access);
  return access.scope;
}
