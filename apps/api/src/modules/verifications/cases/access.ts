import { verificationCasesContract } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../../auth/identity/index.js";
import { requireMerchantSessionPolicy } from "../../merchants/access/index.js";

export function requireVerificationCaseActor(context: AuthContext | null) {
  if (context?.principal.kind !== "session") {
    throw new AppError("unauthorized", "A user session is required.");
  }

  const access = requireMerchantSessionPolicy(
    context,
    verificationCasesContract.start.config.access,
    "An owner or admin session is required.",
  );

  return { userId: access.userId, merchantId: access.scope.merchant_id };
}
