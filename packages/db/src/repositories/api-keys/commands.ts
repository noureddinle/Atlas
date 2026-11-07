import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { lockMerchantById } from "../merchants/queries.js";
import { apiKeySelection, qualifiedApiKeyColumns } from "./columns.js";
import type { ApiKey, ApiKeyScope, ApiKeyTarget, CreateApiKeyInput } from "./types.js";
import { assertApiKeyLabel, assertCreateApiKeyInput } from "./validation.js";

// The service generates the secret and digest, checks the actor's permissions,
// and appends its audit record in this transaction. Raw secrets are never stored.
export async function createApiKey(
  trx: Transaction<Database>,
  input: CreateApiKeyInput,
): Promise<ApiKey | undefined> {
  assertCreateApiKeyInput(input);
  const merchant = await lockMerchantById(trx, input.merchant_id);
  if (
    !merchant ||
    merchant.status === "suspended" ||
    merchant.status === "rejected" ||
    (input.mode === "live" && merchant.status !== "approved")
  ) {
    return undefined;
  }

  return trx
    .insertInto("api_keys")
    .values({
      merchant_id: input.merchant_id,
      mode: input.mode,
      key_hash: input.key_hash,
      prefix: input.prefix,
      label: input.label,
      permissions: [...input.permissions],
      created_at: sql<Date>`statement_timestamp()`,
      expires_at: sql<Date>`statement_timestamp() + ${input.ttl_seconds} * interval '1 second'`,
    })
    .onConflict((conflict) => conflict.column("key_hash").doNothing())
    .returning(apiKeySelection)
    .executeTakeFirst();
}

// Permissions and expiry are immutable through this repository. Rotate a key
// by creating its replacement and revoking the old one in one transaction.
export async function renameApiKey(
  trx: Transaction<Database>,
  input: ApiKeyTarget,
  label: string,
): Promise<ApiKey | undefined> {
  assertApiKeyLabel(label);
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;

  return trx
    .updateTable("api_keys")
    .set({ label })
    .where("id", "=", input.api_key_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .returning(apiKeySelection)
    .executeTakeFirst();
}

// Usage tracking is not authorization. Authenticate with the required scope,
// then recheck under lock for a protected business write.
export async function touchApiKey(
  trx: Transaction<Database>,
  input: ApiKeyTarget,
): Promise<ApiKey | undefined> {
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;

  return trx
    .updateTable("api_keys")
    .from("merchants")
    .set({ last_used_at: sql<Date>`greatest(api_keys.last_used_at, statement_timestamp())` })
    .whereRef("merchants.id", "=", "api_keys.merchant_id")
    .where("api_keys.id", "=", input.api_key_id)
    .where("api_keys.merchant_id", "=", input.merchant_id)
    .where("api_keys.mode", "=", input.mode)
    .where("api_keys.revoked_at", "is", null)
    .where("api_keys.expires_at", ">", sql<Date>`statement_timestamp()`)
    .where(sql<boolean>`cardinality(api_keys.permissions) > 0`)
    .where("merchants.status", "not in", ["suspended", "rejected"])
    .where((eb) =>
      eb.or([eb("api_keys.mode", "=", "test"), eb("merchants.status", "=", "approved")]),
    )
    .returning(qualifiedApiKeyColumns)
    .executeTakeFirst();
}

export async function revokeApiKey(
  trx: Transaction<Database>,
  input: ApiKeyTarget,
): Promise<ApiKey | undefined> {
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;

  return trx
    .updateTable("api_keys")
    .set({ revoked_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", input.api_key_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("mode", "=", input.mode)
    .where("revoked_at", "is", null)
    .returning(apiKeySelection)
    .executeTakeFirst();
}

export async function revokeMerchantApiKeys(
  trx: Transaction<Database>,
  scope: ApiKeyScope,
  exceptApiKeyId?: string,
): Promise<bigint> {
  if (!(await lockMerchantById(trx, scope.merchant_id))) return 0n;

  let query = trx
    .updateTable("api_keys")
    .set({ revoked_at: sql<Date>`statement_timestamp()` })
    .where("merchant_id", "=", scope.merchant_id)
    .where("mode", "=", scope.mode)
    .where("revoked_at", "is", null);
  if (exceptApiKeyId !== undefined) query = query.where("id", "!=", exceptApiKeyId);
  const result = await query.executeTakeFirstOrThrow();
  return result.numUpdatedRows;
}
