import type { Kysely } from "kysely";
import type { Database } from "../../client/types.js";
import type {
  IdempotencyRecord,
  IdempotencyScope,
} from "./types.js";
import {
  normalizeIdempotencyScope,
  storageKey,
} from "./validation.js";

// Support view excludes response bodies and lock tokens.
export async function findIdempotencyRecord(
  db: Kysely<Database>,
  input: IdempotencyScope & { idempotency_key: string },
): Promise<IdempotencyRecord | undefined> {
  const scope = normalizeIdempotencyScope(input);

  const row = await db
    .selectFrom("idempotency_keys")
    .select([
      "request_method",
      "request_path",
      "request_hash",
      "locked_at",
      "response_code",
      "created_at",
    ])
    .where(scope.ownerColumn, "=", scope.ownerId)
    .where("key", "=", storageKey(scope, input.idempotency_key))
    .executeTakeFirst();

  if (!row) return undefined;

  const record = {
    ...row,
    idempotency_key: input.idempotency_key,
  };

  if (scope.ownerColumn === "user_id") {
    return {
      ...record,
      user_id: scope.user_id,
    };
  }

  return {
    ...record,
    merchant_id: scope.merchant_id,
    mode: scope.mode,
  };
}