import {
  type ApiKeyListResponse,
  type ApiKeyParams,
  ApiKeyParamsSchema,
  type ApiKeyResponse,
  ApiKeyResponseSchema,
  apiKeysContract,
  type CreateApiKeyBody,
  CreateApiKeyBodySchema,
  type CreateApiKeyResponse,
  CreateApiKeyResponseSchema,
  type MerchantModeParams,
  MerchantModeParamsSchema,
  type PaginationQuery,
  PaginationQuerySchema,
  type RenameApiKeyBody,
  RenameApiKeyBodySchema,
  UuidSchema,
} from "@software/contract";
import {
  type ApiKey,
  type ApiKeyScope,
  type ApiKeyTarget,
  appendAuditLog,
  createApiKey,
  type DatabaseClient,
  type DatabaseTransaction,
  findApiKeyById,
  listMerchantApiKeys,
  type Merchant,
  renameApiKey,
  revokeApiKey,
  withTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import { executeIdempotently } from "../../idempotency/index.js";
import type { ApiCrypto } from "../crypto/index.js";
import { lockMerchantAccess } from "../merchants/access.js";
import { toApiKeyDto } from "./mappers.js";

export interface ApiKeysServiceOptions {
  db: DatabaseClient;
  crypto: ApiCrypto;
}

function parseScope(params: MerchantModeParams): ApiKeyScope {
  const parsed = MerchantModeParamsSchema.safeParse(params);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid merchant or mode.",
    );
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };
}

function parseTarget(params: ApiKeyParams): ApiKeyTarget {
  const parsed = ApiKeyParamsSchema.safeParse(params);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid API key identifiers.",
    );
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    api_key_id: parsed.data.apiKeyId.toLowerCase(),
  };
}

function parseCreateBody(
  body: CreateApiKeyBody,
): CreateApiKeyBody {
  const parsed = CreateApiKeyBodySchema.safeParse(body);

  if (!parsed.success) {
    throw new AppError(
      "validation_error",
      "Invalid API key details.",
    );
  }

  return {
    ...parsed.data,
    permissions: [...parsed.data.permissions].sort(),
  };
}

function routePath(
  template: string,
  scope: ApiKeyScope | ApiKeyTarget,
): string {
  const path = template
    .replace(":merchantId", scope.merchant_id)
    .replace(":mode", scope.mode);

  return "api_key_id" in scope
    ? path.replace(":apiKeyId", scope.api_key_id)
    : path;
}

function assertCanIssue(
  merchant: Merchant,
  mode: ApiKeyScope["mode"],
): void {
  if (
    merchant.status === "suspended" ||
    merchant.status === "rejected" ||
    (mode === "live" && merchant.status !== "approved")
  ) {
    throw new AppError(
      "forbidden",
      "Merchant cannot issue API keys in this mode.",
    );
  }
}

async function loadApiKey(
  db: DatabaseClient,
  target: ApiKeyTarget,
): Promise<ApiKey> {
  const key = await findApiKeyById(db, target);

  if (!key) {
    throw new AppError("not_found", "API key not found.");
  }

  return key;
}

export function createApiKeysService({
  db,
  crypto,
}: ApiKeysServiceOptions) {
  async function issue(
    trx: DatabaseTransaction,
    scope: ApiKeyScope,
    input: CreateApiKeyBody,
  ): Promise<{ record: ApiKey; secret: string }> {
    const generated = crypto.apiKeyHasher.generate(
      "sk",
      scope.mode,
    );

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
            ...(issued.record.expires_at
              ? { expires_at: issued.record.expires_at }
              : {}),
          },
        });

        return {
          apiKey: toApiKeyDto(issued.record),
          secret: issued.secret,
        };
      },
    });
  }

  async function list(
    actorId: string,
    params: MerchantModeParams,
    query: PaginationQuery,
  ): Promise<ApiKeyListResponse> {
    const scope = parseScope(params);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError(
        "validation_error",
        "Invalid pagination parameters.",
      );
    }

    const cursor =
      parsed.data.cursor === undefined
        ? undefined
        : UuidSchema.safeParse(parsed.data.cursor);

    if (cursor && !cursor.success) {
      throw new AppError(
        "validation_error",
        "Invalid API key cursor.",
      );
    }

    return withTransaction(db, async (trx) => {
      await lockMerchantAccess(
        trx,
        actorId,
        scope.merchant_id,
        apiKeysContract.list.config.access.roles,
      );

      if (
        cursor?.success &&
        !(await findApiKeyById(trx, {
          ...scope,
          api_key_id: cursor.data,
        }))
      ) {
        throw new AppError(
          "validation_error",
          "Invalid API key cursor.",
        );
      }

      const page = await listMerchantApiKeys(trx, {
        ...scope,
        limit: Number(parsed.data.limit ?? "50"),
        ...(cursor?.success
          ? { after_api_key_id: cursor.data }
          : {}),
      });

      return {
        items: page.items.map(toApiKeyDto),
        nextCursor: page.next_cursor,
      };
    });
  }

  async function get(
    actorId: string,
    params: ApiKeyParams,
  ): Promise<ApiKeyResponse> {
    const target = parseTarget(params);

    return withTransaction(db, async (trx) => {
      await lockMerchantAccess(
        trx,
        actorId,
        target.merchant_id,
        apiKeysContract.get.config.access.roles,
      );

      return {
        apiKey: toApiKeyDto(await loadApiKey(trx, target)),
      };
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
      throw new AppError(
        "validation_error",
        "Invalid API key label.",
      );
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

        const renamed = await renameApiKey(
          trx,
          target,
          parsed.data.label,
        );

        if (!renamed) {
          throw new Error(
            "The locked API key could not be renamed",
          );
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
          throw new AppError(
            "conflict",
            "The API key changed. Refresh and try again.",
          );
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
          throw new AppError(
            "conflict",
            "Revoked API keys cannot be rotated.",
          );
        }

        const issued = await issue(trx, target, input);

        if (!(await revokeApiKey(trx, target))) {
          throw new AppError(
            "conflict",
            "The API key changed. Refresh and try again.",
          );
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
            ...(issued.record.expires_at
              ? { expires_at: issued.record.expires_at }
              : {}),
          },
        });

        return {
          apiKey: toApiKeyDto(issued.record),
          secret: issued.secret,
        };
      },
    });
  }

  return { create, list, get, rename, revoke, rotate };
}

export type ApiKeysService =
  ReturnType<typeof createApiKeysService>;