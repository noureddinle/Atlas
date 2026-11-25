import { earmarksContract } from "@atlas/contract";
import type { DatabaseClient, DatabaseTransaction, EarmarkScope } from "@atlas/db";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantRead,
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantActor,
} from "../merchants/access/index.js";

export {
  requireMerchantActor as requireEarmarkActor,
} from "../merchants/access/index.js";

export function authorizeEarmarkWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  operation: "create" | "update" | "archive",
): Promise<void> {
  return authorizeMerchantWrite(
    trx,
    access,
    earmarksContract[operation].config.access,
  );
}

export async function authorizeEarmarkRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: "list" | "get",
): Promise<EarmarkScope> {
  const access = requireMerchantActor(context);

  await authorizeMerchantRead(
    db,
    access,
    earmarksContract[operation].config.access,
  );

  return access.scope;
}