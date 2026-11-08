import type {
  CompleteIdempotentRequestInput,
  DatabaseClient,
  DatabaseTransaction,
  IdempotencyScope,
  IdempotentMethod,
} from "@software/db";
import type { z } from "zod";

export type IdempotencyPayload =
  CompleteIdempotentRequestInput["response_body"];

export interface IdempotencyRequest {
  method: IdempotentMethod;

  /** Concrete resource path without a query string. */
  path: string;

  body: IdempotencyPayload;
  query?: IdempotencyPayload;
}

export interface IdempotencyOptions<T extends IdempotencyPayload>
  extends IdempotencyRequest {
  db: DatabaseClient;

  /** Selected by the server after authentication. */
  scope: IdempotencyScope;

  key: string;
  responseCode: number;
  responseSchema: z.ZodType<T>;

  /** Checks and locks only. Runs for fresh requests and replays. */
  authorize: (trx: DatabaseTransaction) => Promise<void>;

  /** Database operations using this transaction. */
  execute: (trx: DatabaseTransaction) => Promise<T>;
}