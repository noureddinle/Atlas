import type { DatabaseClient } from "@atlas/db";
import { createTransactionsReadService } from "./reads.js";

export interface TransactionsServiceOptions {
  db: DatabaseClient;
}

export function createTransactionsService({
  db,
}: TransactionsServiceOptions) {
  const reads = createTransactionsReadService({ db });

  return {
    list: reads.list,
    get: reads.get,
  };
}

export type TransactionsService = ReturnType<
  typeof createTransactionsService
>;