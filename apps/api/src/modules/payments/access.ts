import { paymentsContract } from "@atlas/contract";
import type { AuthContext } from "../auth/identity/index.js";
import { requireMerchantPolicy } from "../merchants/access/index.js";

type PaymentOperation = keyof typeof paymentsContract;

export function requireAccess(context: AuthContext | null, operation: PaymentOperation) {
  return requireMerchantPolicy(context, paymentsContract[operation].config.access);
}
