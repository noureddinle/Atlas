import type { Selectable } from "kysely";
import type { Database } from "../../client/types.js";
import type { JsonValue } from "../../generated/db.js";

type KeyRow = Selectable<Database["idempotency_keys"]>;

export interface IdempotencyScope {
  merchant_id: string;
  mode: "test" | "live";
}

export type IdempotentMethod = "POST" | "PUT" | "PATCH" | "DELETE";

export interface IdempotentRequest extends IdempotencyScope {
  /** The client's Idempotency-Key header (1-255 printable ASCII). */
  idempotency_key: string;
  /** SHA-256 hex of the canonical request (method, path, body), computed by the service. */
  request_hash: string;
}

export interface BeginIdempotentRequestInput extends IdempotentRequest {
  request_method: IdempotentMethod;
  /** Route path without query string, e.g. "/v1/payments". */
  request_path: string;
  /** After this long without a response, another request may take over. Default 60 s. */
  lock_timeout_seconds?: number;
  /** Keys older than this are forgotten and may be reused. Default 24 h. */
  retention_seconds?: number;
}

export type BeginIdempotentRequestResult =
  /** Proceed with the request, then complete (or release) with this lock token. */
  | { state: "started"; recovered: boolean; lock_token: string }
  /** Same key, same request, already answered: return this response. */
  | { state: "replay"; response_code: number; response_body: JsonValue | null }
  /** Same key is being processed right now: answer 409 and let the client retry. */
  | { state: "in_progress" }
  /** Same key was used for a different request: answer 422. */
  | { state: "mismatch" };

export interface HeldIdempotentRequest extends IdempotentRequest {
  /** From `beginIdempotentRequest`. A takeover by another request invalidates it. */
  lock_token: string;
}

export interface CompleteIdempotentRequestInput extends HeldIdempotentRequest {
  /** Final response to replay. 2xx and non-transient 4xx only; release instead on 5xx, 408, 409, 425, 429. */
  response_code: number;
  response_body: JsonValue | null;
}

export interface PruneIdempotencyKeysInput {
  retention_seconds?: number;
  limit?: number;
}

export interface IdempotencyRecord {
  merchant_id: string;
  mode: IdempotencyScope["mode"];
  idempotency_key: string;
  request_method: string;
  request_path: string;
  request_hash: string;
  locked_at: KeyRow["locked_at"];
  response_code: KeyRow["response_code"];
  created_at: KeyRow["created_at"];
}
