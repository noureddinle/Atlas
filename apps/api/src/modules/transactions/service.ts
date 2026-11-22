import type { DatabaseClient } from "@atlas/db";
import type { ResourceChangeSource } from "@atlas/infra";
import {
  createTransactionsReadService,
  createTransactionsStreamReadService,
} from "./reads.js";
import { createTransactionsStreamService } from "./stream.js";

export interface TransactionsServiceOptions {
  db: DatabaseClient;
  changes?: ResourceChangeSource;
}

export function createTransactionsService({
  db,
  changes,
}: TransactionsServiceOptions) {
  const reads = createTransactionsReadService({ db });

  const streams = createTransactionsStreamService({
    ...createTransactionsStreamReadService({ db }),
    ...(changes ? { changes } : {}),
  });

  return {
    list: reads.list,
    get: reads.get,
    stream: streams.stream,
  };
}

export type TransactionsService = ReturnType<
  typeof createTransactionsService
>;