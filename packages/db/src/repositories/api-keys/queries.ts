import { type Kysely, sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { apiKeySelection, qualifiedApiKeyColumns } from "./columns.js";
import type {
  ApiKey,
  ApiKeyPage,
  ApiKeyTarget,
  AuthenticateApiKeyInput,
  ListMerchantApiKeysInput,
} from "./types.js";
import { assertApiKeyHash, assertApiKeyPermission } from "./validation.js";

function activeKey(db: Kysely<Database>, input: AuthenticateApiKeyInput) {
  assertApiKeyHash(input.key_hash);
  assertApiKeyPermission(input.required_permission);

  return db
    .selectFrom("api_keys")
    .innerJoin("merchants", "merchants.id", "api_keys.merchant_id")
    .select(qualifiedApiKeyColumns)
    .where("api_keys.key_hash", "=", input.key_hash)
    .where("api_keys.mode", "=", input.mode)
    .where("api_keys.revoked_at", "is", null)
    .where("api_keys.expires_at", ">", sql<Date>`statement_timestamp()`)
    .where(
      sql<boolean>`api_keys.permissions @> ARRAY[${input.required_permission}]::public.api_key_permission[]`,
    )
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      eb.or([eb("api_keys.mode", "=", "test"), eb("merchants.status", "=", "approved")]),
    );
}

export function findActiveApiKeyByHash(
  db: Kysely<Database>,
  input: AuthenticateApiKeyInput,
): Promise<ApiKey | undefined> {
  return activeKey(db, input).executeTakeFirst();
}

// For privileged writes, recheck under a lock in the SAME transaction as the
// protected business operation. Revocation/status changes then cannot race it.
export async function lockActiveApiKeyByHash(
  trx: Transaction<Database>,
  input: AuthenticateApiKeyInput,
): Promise<ApiKey | undefined> {
  const candidate = await findActiveApiKeyByHash(trx, input);
  if (!candidate || !(await lockMerchantById(trx, candidate.merchant_id))) return undefined;
  return activeKey(trx, input).forUpdate("api_keys").executeTakeFirst();
}

export function findApiKeyById(
  db: Kysely<Database>,
  input: ApiKeyTarget,
): Promise<ApiKey | undefined> {
  return db
    .selectFrom("api_keys")
    .select(apiKeySelection)
    .where("id", "=", input.api_key_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .executeTakeFirst();
}

export async function listMerchantApiKeys(
  db: Kysely<Database>,
  input: ListMerchantApiKeysInput,
): Promise<ApiKeyPage> {
  const limit = input.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError("API key page limit must be between 1 and 100");
  }

  let query = db
    .selectFrom("api_keys")
    .select(apiKeySelection)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .limit(limit + 1);

  if (input.after_api_key_id !== undefined) {
    query = query.where(sql<boolean>`
      (api_keys.created_at, api_keys.id) < (
        SELECT cursor.created_at, cursor.id FROM public.api_keys AS cursor
        WHERE cursor.id = ${input.after_api_key_id}::uuid
          AND cursor.merchant_id = ${input.merchant_id}::uuid
          AND cursor.mode = ${input.mode}::public.env_mode
      )
    `);
  }

  const rows = await query.execute();
  const items = rows.slice(0, limit);
  return {
    items,
    next_cursor: rows.length > limit ? (items[items.length - 1]?.id ?? null) : null,
  };
}
