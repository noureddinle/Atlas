import { type AccessPolicy, MerchantParamsSchema } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";

type MerchantPolicy = Extract<AccessPolicy, { kind: "merchant" }>;

export function requireActor(context: AuthContext | null, policy: MerchantPolicy) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;

  if (
    principal.kind !== "session" ||
    !merchant ||
    !policy.roles.some((role) => role === merchant.role)
  ) {
    throw new AppError(
      "forbidden",
      "An owner or admin session is required to manage bank accounts.",
    );
  }

  const parsed = MerchantParamsSchema.safeParse({
    merchantId: merchant.merchantId,
  });

  if (!parsed.success) {
    throw new AppError("forbidden", "Merchant access is required.");
  }

  return {
    userId: principal.user.id,
    merchantId: parsed.data.merchantId.toLowerCase(),
  };
}
