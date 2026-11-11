import { MerchantModeParamsSchema } from "@software/contract";
import type { LedgerScope } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";

export function requireScope(context: AuthContext | null): LedgerScope {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  if (!context.merchant || context.principal.kind === "checkout_token") {
    throw new AppError("forbidden", "Merchant access is required.");
  }

  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: context.merchant.merchantId,
    mode: context.merchant.mode,
  });

  if (!parsed.success) {
    throw new AppError("forbidden", "Merchant and mode access is required.");
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };
}

export function requireSessionScope(context: AuthContext | null): LedgerScope {
  const scope = requireScope(context);

  if (context?.principal.kind !== "session") {
    throw new AppError("forbidden", "A user session is required for transaction history.");
  }

  return scope;
}
