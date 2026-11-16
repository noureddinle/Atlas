import { AppError } from "@software/shared";
import type { AuthContext } from "../../../middleware/index.js";
export function requireVerificationCaseActor(context: AuthContext | null) {
  if (context?.principal.kind !== "session")
    throw new AppError("unauthorized", "A user session is required.");
  if (!context.merchant || !["owner", "admin"].includes(context.merchant.role ?? ""))
    throw new AppError("forbidden", "An owner or admin session is required.");
  return { userId: context.principal.user.id, merchantId: context.merchant.merchantId };
}
