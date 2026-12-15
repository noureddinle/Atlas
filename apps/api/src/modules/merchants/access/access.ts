import { type ApiKeyPermission, type MemberRole, MerchantParamsSchema } from "@atlas/contract";
import {
  type AuditActor,
  type DatabaseClient,
  type DatabaseTransaction,
  findActiveApiKeyByHash,
  lockActiveApiKeyByHash,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import type { AuthContext } from "../../auth/identity/index.js";
import { lockMerchantAccess, requireMerchantAccess } from "./membership.js";

export interface MerchantOperationPolicy {
  roles: readonly MemberRole[];
  apiKeyPermission?: ApiKeyPermission;
}

export function requireMerchantActor(context: AuthContext | null) {
  if (!context) throw new AppError("unauthorized", "Authentication failed.");
  const { principal, merchant } = context;
  // MCP tokens are refused here, so a service stays closed to them until it opts in.
  if (!merchant || principal.kind === "checkout_token" || principal.kind === "mcp_token") {
    throw new AppError("forbidden", "Merchant access is required.");
  }
  const parsed = MerchantParamsSchema.safeParse({ merchantId: merchant.merchantId });
  if (!parsed.success) throw new AppError("forbidden", "Merchant access is required.");
  const scope = { merchant_id: parsed.data.merchantId.toLowerCase() };
  if (principal.kind === "api_key" && principal.apiKey.merchant_id !== scope.merchant_id) {
    throw new AppError("forbidden", "The API key does not match this merchant.");
  }
  const actor: AuditActor =
    principal.kind === "session"
      ? { kind: "user", id: principal.user.id }
      : { kind: "api_key", id: principal.apiKey.id };
  return { principal, scope, actor };
}

export type MerchantActor = ReturnType<typeof requireMerchantActor>;

/**
 * Checks an operation policy against the request's already-authorized context, without a
 * database read. Use authorizeMerchantRead/Write when the operation needs fresh access.
 */
export function requireMerchantPolicy(
  context: AuthContext | null,
  policy: MerchantOperationPolicy,
): MerchantActor {
  const access = requireMerchantActor(context);
  const { principal } = access;
  if (principal.kind === "session") {
    const role = context?.merchant?.role;
    if (!policy.roles.some((allowed) => allowed === role)) {
      throw new AppError("forbidden", "Your merchant role does not permit this operation.");
    }
  } else if (
    policy.apiKeyPermission === undefined ||
    !principal.apiKey.permissions.includes(policy.apiKeyPermission)
  ) {
    throw new AppError("forbidden", "The API key does not permit this operation.");
  }
  return access;
}

/**
 * Session-only variant of requireMerchantPolicy. Non-session principals and roles outside the
 * policy receive the caller's forbidden message.
 */
export function requireMerchantSessionPolicy(
  context: AuthContext | null,
  policy: Pick<MerchantOperationPolicy, "roles">,
  forbiddenMessage: string,
) {
  if (!context) throw new AppError("unauthorized", "Authentication failed.");
  const { principal, merchant } = context;
  if (
    principal.kind !== "session" ||
    !merchant ||
    !policy.roles.some((allowed) => allowed === merchant.role)
  ) {
    throw new AppError("forbidden", forbiddenMessage);
  }
  return { ...requireMerchantActor(context), principal, userId: principal.user.id };
}

export type MerchantSessionActor = ReturnType<typeof requireMerchantSessionPolicy>;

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
    required_permission: policy.apiKeyPermission,
  });
  if (!key || key.id !== principal.apiKey.id || key.merchant_id !== scope.merchant_id)
    throw new AppError("unauthorized", "Authentication failed.");
}
