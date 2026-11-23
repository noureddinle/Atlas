import { MerchantParamsSchema } from "@atlas/contract";
import type { WalletScope } from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";

export function requireScope(context: AuthContext | null): WalletScope {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  if (!context.merchant || context.principal.kind === "checkout_token") {
    throw new AppError("forbidden", "Merchant access is required.");
  }

  const parsed = MerchantParamsSchema.safeParse({
    merchantId: context.merchant.merchantId,
  });

  if (!parsed.success) {
    throw new AppError("forbidden", "Merchant access is required.");
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    currency: "MAD",
  };
}
