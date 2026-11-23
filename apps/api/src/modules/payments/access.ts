import { MerchantParamsSchema, paymentsContract } from "@atlas/contract";
import type { PaymentScope } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";

type PaymentOperation = keyof typeof paymentsContract;

export function requireAccess(context: AuthContext | null, operation: PaymentOperation) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;
  const policy = paymentsContract[operation].config.access;

  if (!merchant || principal.kind === "checkout_token") {
    throw new AppError("forbidden", "Merchant access is required.");
  }

  const parsed = MerchantParamsSchema.safeParse({
    merchantId: merchant.merchantId,
  });

  if (!parsed.success) {
    throw new AppError("forbidden", "Merchant access is required.");
  }

  const scope: PaymentScope = {
    merchant_id: parsed.data.merchantId.toLowerCase(),
  };

  if (principal.kind === "session") {
    if (!policy.roles.some((role) => role === merchant.role)) {
      throw new AppError("forbidden", "Your merchant role does not permit this operation.");
    }
  } else if (
    principal.apiKey.merchant_id !== scope.merchant_id ||
    !principal.apiKey.permissions.includes(policy.apiKeyPermission)
  ) {
    throw new AppError("forbidden", "The API key does not permit this operation.");
  }

  return { scope, principal };
}
