import {
  type ApiKeyListResponse,
  type ApiKeyParams,
  type ApiKeyResponse,
  apiKeysContract,
  type MerchantModeParams,
  type PaginationQuery,
  PaginationQuerySchema,
  UuidSchema,
} from "@software/contract";
import {
  type DatabaseClient,
  findApiKeyById,
  listMerchantApiKeys,
  withTransaction,
} from "@software/db";
import { AppError } from "@software/shared";
import { lockMerchantAccess } from "../../middleware/index.js";
import { toApiKeyDto } from "./mappers.js";
import { loadApiKey } from "./resources.js";
import { parseScope, parseTarget } from "./validation.js";

export interface ApiKeysReadServiceOptions {
  db: DatabaseClient;
}

export function createApiKeysReadService({ db }: ApiKeysReadServiceOptions) {
  async function list(
    actorId: string,
    params: MerchantModeParams,
    query: PaginationQuery,
  ): Promise<ApiKeyListResponse> {
    const scope = parseScope(params);
    const parsed = PaginationQuerySchema.safeParse(query);

    if (!parsed.success) {
      throw new AppError("validation_error", "Invalid pagination parameters.");
    }

    const cursor =
      parsed.data.cursor === undefined ? undefined : UuidSchema.safeParse(parsed.data.cursor);

    if (cursor && !cursor.success) {
      throw new AppError("validation_error", "Invalid API key cursor.");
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
        throw new AppError("validation_error", "Invalid API key cursor.");
      }

      const page = await listMerchantApiKeys(trx, {
        ...scope,
        limit: Number(parsed.data.limit ?? "50"),
        ...(cursor?.success ? { after_api_key_id: cursor.data } : {}),
      });

      return {
        items: page.items.map(toApiKeyDto),
        nextCursor: page.next_cursor,
      };
    });
  }

  async function get(actorId: string, params: ApiKeyParams): Promise<ApiKeyResponse> {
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

  return { list, get };
}

export type ApiKeysReadService = ReturnType<typeof createApiKeysReadService>;
