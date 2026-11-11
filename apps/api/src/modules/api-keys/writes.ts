import {
  type ApiKeyParams,
  type ApiKeyResponse,
  ApiKeyResponseSchema,
  apiKeysContract,
  type CreateApiKeyBody,
  CreateApiKeyBodySchema,
  type CreateApiKeyResponse,
  CreateApiKeyResponseSchema,
  type MerchantModeParams,
  type RenameApiKeyBody,
  RenameApiKeyBodySchema,
} from "@software/contract";
import {
  type ApiKey,
  type ApiKeyScope,
  type ApiKeyTarget,
  appendAuditLog,
  createApiKey,
  type DatabaseClient,
  type DatabaseTransaction,
  type Merchant,
  renameApiKey,
  revokeApiKey,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import { lockMerchantAccess } from "../../middleware/index.js";
import type { ApiCrypto } from "../crypto/index.js";
import { toApiKeyDto } from "./mappers.js";
import { loadApiKey } from "./resources.js";
import { parseScope, parseTarget } from "./validation.js";

export interface ApiKeysWriteServiceOptions {
  db: DatabaseClient;
  crypto: Pick<ApiCrypto, "apiKeyHasher" | "fieldEncryptor">;
}

function parseCreateBody(body: CreateApiKeyBody): CreateApiKeyBody {
  const parsed = CreateApiKeyBodySchema.safeParse(body);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid API key details.");
  }

  return {
    ...parsed.data,
    permissions: [...parsed.data.permissions].sort(),
  };
}

function routePath(template: string, scope: ApiKeyScope | ApiKeyTarget): string {
  const path = template.replace(":merchantId", scope.merchant_id).replace(":mode", scope.mode);

  return "api_key_id" in scope ? path.replace(":apiKeyId", scope.api_key_id) : path;
}

function assertCanIssue(merchant: Merchant, mode: ApiKeyScope["mode"]): void {
  if (
    merchant.status === "suspended" ||
    merchant.status === "rejected" ||
    (mode === "live" && merchant.status !== "approved")
  ) {
    throw new AppError("forbidden", "Merchant cannot issue API keys in this mode.");
  }
}

export function createApiKeysWriteService({ db, crypto }: ApiKeysWriteServiceOptions) {
  async function issue(
    trx: DatabaseTransaction,
    scope: ApiKeyScope,
    input: CreateApiKeyBody,
  ): Promise<{ record: ApiKey; secret: string }> {
    const generated = crypto.apiKeyHasher.generate("sk", scope.mode);

    const record = await createApiKey(trx, {
      merchant_id: scope.merchant_id,
      mode: scope.mode,
      key_hash: generated.hash,
      prefix: generated.prefix,
      label: input.label,
      permissions: input.permissions,
      ttl_seconds: input.ttlSeconds,
    });

    if (!record) {
      throw new Error("The API key could not be created");
    }

    return { record, secret: generated.key };
  }

  async function create(
    actorId: string,
    params: MerchantModeParams,
    body: CreateApiKeyBody,
    key: string,
  ): Promise<CreateApiKeyResponse> {
    const scope = parseScope(params);
    const input = parseCreateBody(body);

    return executeIdempotently<CreateApiKeyResponse>({
      db,
      scope: { user_id: actorId },
      key,
      method: apiKeysContract.create.method,
      path: routePath(apiKeysContract.create.url, scope),
      body: input,
      responseCode: 201,
      responseSchema: CreateApiKeyResponseSchema,
      responseEncryption: crypto.fieldEncryptor,

      authorize: async (trx) => {
        const merchant = await lockMerchantAccess(
          trx,
          actorId,
          scope.merchant_id,
          apiKeysContract.create.config.access.roles,
        );

        assertCanIssue(merchant, scope.mode);
      },

      execute: async (trx) => {
        const issued = await issue(trx, scope, input);

        await appendAuditLog(trx, {
          merchant_id: scope.merchant_id,
          actor: { kind: "user", id: actorId },
          action: "api_key.created",
          target: { kind: "api_key", id: issued.record.id },
          metadata: {
            mode: scope.mode,
            permissions: issued.record.permissions,
            ...(issued.record.expires_at ? { expires_at: issued.record.expires_at } : {}),
          },
        });

        return {
          apiKey: toApiKeyDto(issued.record),
          secret: issued.secret,
        };
      },
    });
  }

  async function rename(
    actorId: string,
    params: ApiKeyParams,
    body: RenameApiKeyBody,
    key: string,
  ): Promise<ApiKeyResponse> {
    const target = parseTarget(params);
    const parsed = RenameApiKeyBodySchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid API key label.");
    }

    return executeIdempotently<ApiKeyResponse>({
      db,
      scope: { user_id: actorId },
      key,
      method: apiKeysContract.rename.method,
      path: routePath(apiKeysContract.rename.url, target),
      body: parsed.data,
      responseCode: 200,
      responseSchema: ApiKeyResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(
          trx,
          actorId,
          target.merchant_id,
          apiKeysContract.rename.config.access.roles,
        );
      },

      execute: async (trx) => {
        const before = await loadApiKey(trx, target);

        if (before.label === parsed.data.label) {
          return { apiKey: toApiKeyDto(before) };
        }

        const renamed = await renameApiKey(trx, target, parsed.data.label);

        if (!renamed) {
          throw new Error("The locked API key could not be renamed");
        }

        await appendAuditLog(trx, {
          merchant_id: target.merchant_id,
          actor: { kind: "user", id: actorId },
          action: "api_key.renamed",
          target: { kind: "api_key", id: renamed.id },
          metadata: { mode: target.mode },
        });

        return { apiKey: toApiKeyDto(renamed) };
      },
    });
  }

  async function revoke(
    actorId: string,
    params: ApiKeyParams,
    key: string,
  ): Promise<ApiKeyResponse> {
    const target = parseTarget(params);

    return executeIdempotently<ApiKeyResponse>({
      db,
      scope: { user_id: actorId },
      key,
      method: apiKeysContract.revoke.method,
      path: routePath(apiKeysContract.revoke.url, target),
      body: {},
      responseCode: 200,
      responseSchema: ApiKeyResponseSchema,

      authorize: async (trx) => {
        await lockMerchantAccess(
          trx,
          actorId,
          target.merchant_id,
          apiKeysContract.revoke.config.access.roles,
        );
      },

      execute: async (trx) => {
        const before = await loadApiKey(trx, target);

        if (before.revoked_at !== null) {
          return { apiKey: toApiKeyDto(before) };
        }

        const revoked = await revokeApiKey(trx, target);

        if (!revoked) {
          throw new AppError("conflict", "The API key changed. Refresh and try again.");
        }

        await appendAuditLog(trx, {
          merchant_id: target.merchant_id,
          actor: { kind: "user", id: actorId },
          action: "api_key.revoked",
          target: { kind: "api_key", id: revoked.id },
          metadata: { mode: target.mode },
        });

        return { apiKey: toApiKeyDto(revoked) };
      },
    });
  }

  async function rotate(
    actorId: string,
    params: ApiKeyParams,
    body: CreateApiKeyBody,
    key: string,
  ): Promise<CreateApiKeyResponse> {
    const target = parseTarget(params);
    const input = parseCreateBody(body);

    return executeIdempotently<CreateApiKeyResponse>({
      db,
      scope: { user_id: actorId },
      key,
      method: apiKeysContract.rotate.method,
      path: routePath(apiKeysContract.rotate.url, target),
      body: input,
      responseCode: 201,
      responseSchema: CreateApiKeyResponseSchema,
      responseEncryption: crypto.fieldEncryptor,

      authorize: async (trx) => {
        const merchant = await lockMerchantAccess(
          trx,
          actorId,
          target.merchant_id,
          apiKeysContract.rotate.config.access.roles,
        );

        assertCanIssue(merchant, target.mode);
      },

      execute: async (trx) => {
        const before = await loadApiKey(trx, target);

        if (before.revoked_at !== null) {
          throw new AppError("conflict", "Revoked API keys cannot be rotated.");
        }

        const issued = await issue(trx, target, input);

        if (!(await revokeApiKey(trx, target))) {
          throw new AppError("conflict", "The API key changed. Refresh and try again.");
        }

        await appendAuditLog(trx, {
          merchant_id: target.merchant_id,
          actor: { kind: "user", id: actorId },
          action: "api_key.rotated",
          target: { kind: "api_key", id: issued.record.id },
          metadata: {
            mode: target.mode,
            previous_key_id: before.id,
            permissions: issued.record.permissions,
            ...(issued.record.expires_at ? { expires_at: issued.record.expires_at } : {}),
          },
        });

        return {
          apiKey: toApiKeyDto(issued.record),
          secret: issued.secret,
        };
      },
    });
  }

  return { create, rename, revoke, rotate };
}

export type ApiKeysWriteService = ReturnType<typeof createApiKeysWriteService>;
