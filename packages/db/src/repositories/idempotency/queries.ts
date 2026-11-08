import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import { normalizeLedgerScope } from "../ledger/validation.js";
import type { IdempotencyRecord, IdempotencyScope } from "./types.js";
import { clientKey, storageKey } from "./validation.js";

// Support/debugging view. The stored response body is not returned.
export async function findIdempotencyRecord(
  db: Kysely<Database>,
  input: IdempotencyScope & { idempotency_key: string },
): Promise<IdempotencyRecord | undefined> {
  const scope = normalizeLedgerScope(input);
  const row = await db
    .selectFrom("idempotency_keys")
    .select([
      "merchant_id",
      "key",
      "request_method",
      "request_path",
      "request_hash",
      "locked_at",
      "response_code",
      "created_at",
    ])
    .where("merchant_id", "=", scope.merchant_id)
    .where("key", "=", storageKey(scope, input.idempotency_key))
    .executeTakeFirst();
  if (!row) return undefined;
  const { key, ...rest } = row;
  const parsed = clientKey(key);
  return { ...rest, mode: parsed.mode, idempotency_key: parsed.key };
}
