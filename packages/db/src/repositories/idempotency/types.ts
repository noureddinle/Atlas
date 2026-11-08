import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonValue } from "../../generated/db.js";

type KeyRow = Selectable<Database["idempotency_keys"]>;

export interface MerchantIdempotencyScope {
  merchant_id: string;
  mode: "test" | "live";
  user_id?: never;
}

export interface UserIdempotencyScope {
  user_id: string;
  merchant_id?: never;
  mode?: never;
}

export type IdempotencyScope =
  | MerchantIdempotencyScope
  | UserIdempotencyScope;

export type IdempotentMethod = "POST" | "PUT" | "PATCH" | "DELETE";

export type IdempotentRequest = IdempotencyScope & {
  idempotency_key: string;
  request_hash: string;
};

export type BeginIdempotentRequestInput = IdempotentRequest & {
  request_method: IdempotentMethod;
  request_path: string;
  lock_timeout_seconds?: number;
  retention_seconds?: number;
};

export type BeginIdempotentRequestResult =
  | {
      state: "started";
      recovered: boolean;
      lock_token: string;
    }
  | {
      state: "replay";
      response_code: number;
      response_body: JsonValue | null;
    }
  | { state: "in_progress" }
  | { state: "mismatch" };

export type HeldIdempotentRequest = IdempotentRequest & {
  lock_token: string;
};

export type CompleteIdempotentRequestInput = HeldIdempotentRequest & {
  response_code: number;
  response_body: JsonValue | null;
};

export interface PruneIdempotencyKeysInput {
  retention_seconds?: number;
  limit?: number;
}

export type IdempotencyRecord = IdempotencyScope & {
  idempotency_key: string;
  request_method: string;
  request_path: string;
  request_hash: string;
  locked_at: KeyRow["locked_at"];
  response_code: KeyRow["response_code"];
  created_at: KeyRow["created_at"];
};