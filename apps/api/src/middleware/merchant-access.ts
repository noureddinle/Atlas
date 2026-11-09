import {
  type ApiKeyPermission,
  type MemberRole,
  MerchantModeParamsSchema,
} from "@software/contract";
import {
  type AuditActor,
  type DatabaseClient,
  type DatabaseTransaction,
  findActiveApiKeyByHash,
  lockActiveApiKeyByHash,
} from "@software/db";
import { AppError } from "@software/shared";
import { lockMerchantAccess, requireMerchantAccess } from "../modules/merchants/access.js";
import type { AuthContext } from "./types.js";

export interface MerchantOperationPolicy {
  roles: readonly MemberRole[];
  apiKeyPermission?: ApiKeyPermission;
}

export function requireMerchantActor(context: AuthContext | null) {
  if (!context) throw new AppError("unauthorized", "Authentication failed.");
  const { principal, merchant } = context;
  if (!merchant || principal.kind === "checkout_token") {
    throw new AppError("forbidden", "Merchant access is required.");
  }
  const parsed = MerchantModeParamsSchema.safeParse({
    merchantId: merchant.merchantId,
    mode: merchant.mode,
  });
  if (!parsed.success) throw new AppError("forbidden", "Merchant and mode access is required.");
  const scope = { merchant_id: parsed.data.merchantId.toLowerCase(), mode: parsed.data.mode };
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

export type MerchantActor = ReturnType<typeof requireMerchantActor>;

/** Fresh service-level read authorization, also used by callers outside HTTP. */
export async function authorizeMerchantRead(
  db: DatabaseClient,
  access: MerchantActor,
  policy: MerchantOperationPolicy,
): Promise<void> {
  const { principal, scope } = access;
  if (principal.kind === "session") {
    await requireMerchantAccess(db, principal.user.id, scope.merchant_id, policy.roles);
    return;
  }
  if (!policy.apiKeyPermission) throw new AppError("unauthorized", "Authentication failed.");
  const key = await findActiveApiKeyByHash(db, {
    key_hash: principal.keyHash,
    mode: scope.mode,
    required_permission: policy.apiKeyPermission,
  });
  if (!key || key.id !== principal.apiKey.id || key.merchant_id !== scope.merchant_id)
    throw new AppError("unauthorized", "Authentication failed.");
}

/** Call inside the mutation transaction, including before an idempotent replay. */
export async function authorizeMerchantWrite(
  trx: DatabaseTransaction,
  access: MerchantActor,
  policy: MerchantOperationPolicy,
): Promise<void> {
  const { principal, scope } = access;
  if (principal.kind === "session") {
    await lockMerchantAccess(trx, principal.user.id, scope.merchant_id, policy.roles);
    return;
  }
  if (!policy.apiKeyPermission) throw new AppError("unauthorized", "Authentication failed.");
  const key = await lockActiveApiKeyByHash(trx, {
    key_hash: principal.keyHash,
    mode: scope.mode,
    required_permission: policy.apiKeyPermission,
  });
  if (!key || key.id !== principal.apiKey.id || key.merchant_id !== scope.merchant_id)
    throw new AppError("unauthorized", "Authentication failed.");
}
