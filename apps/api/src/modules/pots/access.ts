import { potsContract } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction, PotScope } from "@atlas/db";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../merchants/access/index.js";

export {
  requireMerchantActor as requirePotActor,
} from "../merchants/access/index.js";

export function authorizePotWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  operation: "create" | "update" | "close" | "createTransfer" | "cancelTransfer",
): Promise<void> {
  return authorizeMerchantWrite(
    trx,
    access,
    potsContract[operation].config.access,
  );
}

export async function authorizePotRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: "list" | "get" | "balance" | "listTransfers" | "getTransfer",
): Promise<PotScope> {
  const access = requireMerchantActor(context);

  await authorizeMerchantRead(
    db,
    access,
    potsContract[operation].config.access,
  );

  return access.scope;
}