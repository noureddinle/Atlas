import { MerchantParamsSchema, recipientVerificationsContract } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";

export function requireActor(context: AuthContext | null) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;
  const policy = recipientVerificationsContract.start.config.access;

  if (
    principal.kind !== "session" ||
    !merchant ||
    !policy.roles.some((role) => role === merchant.role)
  ) {
    throw new AppError(
      "forbidden",
      "An owner or admin session is required to manage recipient verifications.",
    );
  }

  const parsed = MerchantParamsSchema.safeParse({ merchantId: merchant.merchantId });

  if (!parsed.success) {
    throw new AppError("forbidden", "Merchant access is required.");
  }

  return {
    userId: principal.user.id,
    merchantId: parsed.data.merchantId.toLowerCase(),
  };
}
