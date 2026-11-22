import type {
  ListTransactionsQuery,
  MerchantModeParams,
  TransactionListResponse,
  TransactionResponse,
} from "@atlas/contract";
import {
  type DatabaseClient,
  findMerchantTransaction,
  listMerchantTransactions,
} from "@atlas/db";
import { AppError } from "@atlas/shared";
import {
  type AuthContext,
  requireSessionPrincipal,
} from "../auth/identity/index.js";
import { authorizeTransactionRead } from "./access.js";
import { toTransactionDto } from "./mappers.js";
import {
  encodeTransactionCursor,
  parseTransactionIdentity,
  parseTransactionQuery,
} from "./validation.js";

export interface TransactionsReadServiceOptions {
  db: DatabaseClient;
}

export function createTransactionsReadService({
  db,
}: TransactionsReadServiceOptions) {
  async function list(
    context: AuthContext | null,
    query: ListTransactionsQuery,
  ): Promise<TransactionListResponse> {
    requireSessionPrincipal(context);

    return db
      .transaction()
      .setIsolationLevel("repeatable read")
      .setAccessMode("read only")
      .execute(async (trx) => {
        const scope = await authorizeTransactionRead(trx, context, "list");
        const input = parseTransactionQuery(query);

        if (input.after !== undefined) {
          const cursor = await findMerchantTransaction(trx, {
            ...input.after,
            ...scope,
          });

          if (!cursor) {
            throw new AppError(
              "validation_error",
              "Invalid transaction cursor.",
            );
          }
        }

        const page = await listMerchantTransactions(trx, {
          ...input,
          ...scope,
        });

        return {
          items: page.items.map(toTransactionDto),
          nextCursor: encodeTransactionCursor(page.next_cursor),
        };
      });
  }

  async function get(
    context: AuthContext | null,
    kind: string,
    resourceId: string,
  ): Promise<TransactionResponse> {
    requireSessionPrincipal(context);

    return db
      .transaction()
      .setIsolationLevel("repeatable read")
      .setAccessMode("read only")
      .execute(async (trx) => {
        const scope = await authorizeTransactionRead(trx, context, "get");
        const identity = parseTransactionIdentity(kind, resourceId);

        const transaction = await findMerchantTransaction(trx, {
          ...identity,
          ...scope,
        });

        if (!transaction) {
          throw new AppError("not_found", "Transaction not found.");
        }

        return {
          transaction: toTransactionDto(transaction),
        };
      });
  }

  return { list, get };
}

export type TransactionsReadService = ReturnType<
  typeof createTransactionsReadService
>;

export function createTransactionsStreamReadService({
  db,
}: TransactionsReadServiceOptions) {
  async function getScope(
    context: AuthContext | null,
    signal: AbortSignal,
  ): Promise<MerchantModeParams> {
    signal.throwIfAborted();

    const scope = await authorizeTransactionRead(db, context, "stream");

    signal.throwIfAborted();

    return {
      merchantId: scope.merchant_id,
      mode: scope.mode,
    };
  }

  return { getScope };
}

export type TransactionsStreamReadService = ReturnType<
  typeof createTransactionsStreamReadService
>;