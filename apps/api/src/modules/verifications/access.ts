import { recipientVerificationsContract } from "@atlas/contract";
import type { AuthContext } from "../auth/identity/index.js";
import { requireMerchantSessionPolicy } from "../merchants/access/index.js";

export function requireActor(context: AuthContext | null) {
  const access = requireMerchantSessionPolicy(
    context,
    recipientVerificationsContract.start.config.access,
    "An owner or admin session is required to manage recipient verifications.",
  );

  return { userId: access.userId, merchantId: access.scope.merchant_id };
}
