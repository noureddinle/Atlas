import { accountVerificationsContract, MerchantModeParamsSchema } from "@software/contract";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";

export function requireActor(context: AuthContext | null) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;
  const policy = accountVerificationsContract.start.config.access;

  if (
    principal.kind !== "session" ||
    !merchant ||
    !policy.roles.some((role) => role === merchant.role)
  ) {
    throw new AppError(
      "forbidden",
      "An owner or admin session is required to manage bank verifications.",
    );
  }

  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: merchant.merchantId,
    mode: merchant.mode,
  });

  if (!parsed.success) {
    throw new AppError("forbidden", "Merchant and mode access is required.");
  }

  return {
    userId: principal.user.id,
    merchantId: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };
}
