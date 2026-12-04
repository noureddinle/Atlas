import { paymentLinksContract } from "@atlas/contract";
import type { DatabaseTransaction } from "@atlas/db";
import type { AuthContext } from "../auth/identity/index.js";
import {
  authorizeMerchantWrite,
  type MerchantActor,
  requireMerchantPolicy,
} from "../merchants/access/index.js";

type MerchantOperation = "create" | "list" | "get" | "update";

export function requireAccess(context: AuthContext | null, operation: MerchantOperation) {
  return requireMerchantPolicy(context, paymentLinksContract[operation].config.access);
}

export function authorizeWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  operation: "create" | "update",
): Promise<void> {
  return authorizeMerchantWrite(trx, access, paymentLinksContract[operation].config.access);
}
