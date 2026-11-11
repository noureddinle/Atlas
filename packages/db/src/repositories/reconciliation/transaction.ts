import { sql } from "kysely";
import type { DatabaseClient, DatabaseTransaction } from "../../client/types.js";

export interface ReconciliationTransactionOptions {
  lockTimeoutMs?: number;
  statementTimeoutMs?: number;
}

/** A dedicated bounded READ COMMITTED transaction for the ledger snapshot barrier. */
export function withReconciliationTransaction<T>(
  db: DatabaseClient,
  execute: (trx: DatabaseTransaction) => Promise<T>,
  { lockTimeoutMs = 5_000, statementTimeoutMs = 15_000 }: ReconciliationTransactionOptions = {},
): Promise<T> {
  for (const value of [lockTimeoutMs, statementTimeoutMs]) {
    if (!Number.isSafeInteger(value) || value < 1 || value > 2_147_483_647) {
      throw new RangeError(
        "Reconciliation timeouts must be positive PostgreSQL millisecond values.",
      );
    }
  }
  return db
    .transaction()
    .setIsolationLevel("read committed")
    .execute(async (trx) => {
      await sql`SELECT set_config('lock_timeout', ${`${lockTimeoutMs}ms`}, true),
      set_config('statement_timeout', ${`${statementTimeoutMs}ms`}, true)`.execute(trx);
      return execute(trx);
    });
}
