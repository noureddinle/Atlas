import { MerchantModeParamsSchema, paymentsContract } from "@software/contract";
import type { PaymentScope } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";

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

  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: merchant.merchantId,
    mode: merchant.mode,
  });

  if (!parsed.success) {
    throw new AppError("forbidden", "Merchant and mode access is required.");
  }

  const scope: PaymentScope = {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };

  if (principal.kind === "session") {
    if (!policy.roles.some((role) => role === merchant.role)) {
      throw new AppError("forbidden", "Your merchant role does not permit this operation.");
    }
  } else if (
    principal.apiKey.merchant_id !== scope.merchant_id ||
    principal.apiKey.mode !== scope.mode ||
    !principal.apiKey.permissions.includes(policy.apiKeyPermission)
  ) {
    throw new AppError("forbidden", "The API key does not permit this operation.");
  }

  return { scope, principal };
}
