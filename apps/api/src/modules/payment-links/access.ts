import { MerchantModeParamsSchema, paymentLinksContract } from "@atlas/contract";
import {
  type AuditActor,
  type DatabaseTransaction,
  lockActiveApiKeyByHash,
  type PaymentLinkScope,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../auth/identity/index.js";
import { lockMerchantAccess } from "../merchants/access/index.js";

type MerchantOperation = "create" | "list" | "get" | "update";

export function requireAccess(context: AuthContext | null, operation: MerchantOperation) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;
  const policy = paymentLinksContract[operation].config.access;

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

  const scope: PaymentLinkScope = {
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

  const actor: AuditActor =
    principal.kind === "session"
      ? { kind: "user", id: principal.user.id }
      : { kind: "api_key", id: principal.apiKey.id };

  return { scope, principal, actor };
}

export async function authorizeWrite(
  trx: DatabaseTransaction,
  access: ReturnType<typeof requireAccess>,
  operation: "create" | "update",
): Promise<void> {
  const policy = paymentLinksContract[operation].config.access;
  const { scope, principal } = access;

  if (principal.kind === "session") {
    await lockMerchantAccess(trx, principal.user.id, scope.merchant_id, policy.roles);
    return;
  }

  const key = await lockActiveApiKeyByHash(trx, {
    key_hash: principal.keyHash,
    mode: scope.mode,
    required_permission: policy.apiKeyPermission,
  });

  if (!key || key.id !== principal.apiKey.id || key.merchant_id !== scope.merchant_id) {
    throw new AppError("unauthorized", "Authentication failed.");
  }
}
