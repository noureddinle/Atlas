import { MerchantModeParamsSchema, settlementsContract } from "@software/contract";
import type { DatabaseClient, SettlementScope } from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { requireMerchantAccess } from "../../middleware/index.js";

export async function requireSettlementScope(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: keyof typeof settlementsContract,
): Promise<SettlementScope> {
  if (!context) throw new AppError("unauthorized", "Authentication failed.");
  if (context.principal.kind !== "session" || !context.merchant) {
    throw new AppError("forbidden", "A merchant user session is required to view settlements.");
  }
  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: context.merchant.merchantId,
    mode: context.merchant.mode,
  });
  if (!parsed.success) throw new AppError("forbidden", "Merchant and mode access is required.");
  const scope: SettlementScope = {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };
  await requireMerchantAccess(
    db,
    context.principal.user.id,
    scope.merchant_id,
    settlementsContract[operation].config.access.roles,
  );
  return scope;
}
