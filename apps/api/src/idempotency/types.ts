import type { FieldEncryptor } from "@software/crypto";
import type {
  CompleteIdempotentRequestInput,
  DatabaseClient,
  DatabaseTransaction,
  IdempotencyScope,
  IdempotentMethod,
  IdempotentRequest,
} from "@software/db";
import type { z } from "zod";

export type IdempotencyPayload = CompleteIdempotentRequestInput["response_body"];

export type IdempotencyResponseEncryption = Pick<FieldEncryptor, "encrypt" | "decrypt">;

export type IdempotencyResponseBinding = IdempotentRequest & {
  request_method: IdempotentMethod;
  request_path: string;
  response_code: number;
};

export interface IdempotencyRequest {
  method: IdempotentMethod;

  /** Concrete resource path without a query string. */
  path: string;

  body: IdempotencyPayload;
  query?: IdempotencyPayload;
}

export interface IdempotencyOptions<T extends IdempotencyPayload> extends IdempotencyRequest {
  db: DatabaseClient;

  /** Selected by the server after authentication. */
  scope: IdempotencyScope;

  key: string;
  responseCode: number;
  responseSchema: z.ZodType<T>;

  /** Required by callers whose response contains credentials. */
  responseEncryption?: IdempotencyResponseEncryption;

  /** Checks and locks only. Runs for fresh requests and replays. */
  authorize: (trx: DatabaseTransaction) => Promise<void>;

  /** Database operations using this transaction. */
  execute: (trx: DatabaseTransaction) => Promise<T>;
}

export interface ExternalIdempotencyOptions<T extends IdempotencyPayload, Prepared>
  extends Omit<IdempotencyOptions<T>, "execute"> {
  prepare: (trx: DatabaseTransaction) => Promise<Prepared>;
  /** Runs outside the transaction. Never blindly repeat an uncertain external instruction. */
  execute: (prepared: Prepared) => Promise<T>;
}
