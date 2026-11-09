import { checkoutContract, MerchantModeParamsSchema } from "@software/contract";
import {
  type AuditActor,
  type CheckoutScope,
  type DatabaseClient,
  type DatabaseTransaction,
  findActiveApiKeyByHash,
  lockActiveApiKeyByHash,
} from "@software/db";
import { AppError } from "@software/shared";
import type { AuthContext } from "../../middleware/index.js";
import { lockMerchantAccess, requireMerchantAccess } from "../merchants/access.js";

export function requireActor(context: AuthContext | null) {
  if (!context) {
    throw new AppError("unauthorized", "Authentication failed.");
  }

  const { principal, merchant } = context;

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

  const scope: CheckoutScope = {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };

  if (
    principal.kind === "api_key" &&
    (principal.apiKey.merchant_id !== scope.merchant_id || principal.apiKey.mode !== scope.mode)
  ) {
    throw new AppError("forbidden", "The API key does not match this merchant and mode.");
  }

  const actor: AuditActor =
    principal.kind === "session"
      ? { kind: "user", id: principal.user.id }
      : { kind: "api_key", id: principal.apiKey.id };

  return { principal, scope, actor };
}

export async function authorizeWrite(
  trx: DatabaseTransaction,
  access: ReturnType<typeof requireActor>,
  operation: "create" | "expire",
): Promise<void> {
  const { principal, scope } = access;
  const policy = checkoutContract[operation].config.access;

  if (principal.kind === "session") {
    await lockMerchantAccess(trx, principal.user.id, scope.merchant_id, policy.roles);
    return;
  }

  const apiKey = await lockActiveApiKeyByHash(trx, {
    key_hash: principal.keyHash,
    mode: scope.mode,
    required_permission: policy.apiKeyPermission,
  });

  if (!apiKey || apiKey.id !== principal.apiKey.id || apiKey.merchant_id !== scope.merchant_id) {
    throw new AppError("unauthorized", "Authentication failed.");
  }
}

export async function authorizeRead(
  db: DatabaseClient,
  context: AuthContext | null,
  operation: "list" | "get",
): Promise<CheckoutScope> {
  const { principal, scope } = requireActor(context);
  const policy = checkoutContract[operation].config.access;

  if (principal.kind === "session") {
    await requireMerchantAccess(db, principal.user.id, scope.merchant_id, policy.roles);
  } else {
    const apiKey = await findActiveApiKeyByHash(db, {
      key_hash: principal.keyHash,
      mode: scope.mode,
      required_permission: policy.apiKeyPermission,
    });

    if (!apiKey || apiKey.id !== principal.apiKey.id || apiKey.merchant_id !== scope.merchant_id) {
      throw new AppError("unauthorized", "Authentication failed.");
    }
  }

  return scope;
}
