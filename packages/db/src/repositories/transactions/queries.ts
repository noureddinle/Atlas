import { type RawBuilder, sql } from "kysely";
import type { DatabaseClient } from "../../client/types.js";
import { normalizeLedgerUuid } from "../ledger/validation.js";
import { assertValidDate, pageLimit } from "../shared/validation.js";
import { createTransactionProjection } from "./projections.js";
import type {
  ListMerchantTransactionsInput,
  MerchantTransaction,
  MerchantTransactionPage,
  TransactionTarget,
} from "./types.js";

function normalizeTransactionKind(
  value: unknown,
): MerchantTransaction["kind"] {
  if (value !== "payment" && value !== "refund" && value !== "payout") {
    throw new RangeError("Unknown transaction kind.");
  }

  return value;
}

export async function findMerchantTransaction(
  db: DatabaseClient,
  input: TransactionTarget,
): Promise<MerchantTransaction | undefined> {
  const kind = normalizeTransactionKind(input.kind);
  const resourceId = normalizeLedgerUuid(input.resource_id);
  const projection = createTransactionProjection(input);

  const result = await sql<MerchantTransaction>`
    SELECT activity.*
    FROM (${projection}) AS activity
    WHERE activity.kind = ${kind}::text
      AND activity.resource_id = ${resourceId}::uuid
    LIMIT 1
  `.execute(db);

  return result.rows[0];
}

export async function listMerchantTransactions(
  db: DatabaseClient,
  input: ListMerchantTransactionsInput,
): Promise<MerchantTransactionPage> {
  const limit = pageLimit(input.limit, "Transactions");
  const projection = createTransactionProjection(input);
  const conditions: RawBuilder<boolean>[] = [sql<boolean>`TRUE`];

  if (input.kind !== undefined) {
    const kind = normalizeTransactionKind(input.kind);
    conditions.push(sql<boolean>`activity.kind = ${kind}::text`);
  }

  if (input.wallet_id !== undefined) {
    const walletId = normalizeLedgerUuid(input.wallet_id);
    conditions.push(
      sql<boolean>`activity.wallet_id = ${walletId}::uuid`,
    );
  }

  if (input.status !== undefined) {
    conditions.push(
      sql<boolean>`activity.status = ${input.status}::text`,
    );
  }

  if (input.created_from !== undefined) {
    assertValidDate(input.created_from, "Transaction lower bound");
    conditions.push(
      sql<boolean>`
        activity.created_at >= ${input.created_from}::timestamptz
      `,
    );
  }

  if (input.created_before !== undefined) {
    assertValidDate(input.created_before, "Transaction upper bound");
    conditions.push(
      sql<boolean>`
        activity.created_at < ${input.created_before}::timestamptz
      `,
    );
  }

  if (
    input.created_from !== undefined &&
    input.created_before !== undefined &&
    input.created_from.getTime() >= input.created_before.getTime()
  ) {
    throw new RangeError(
      "Transaction upper bound must be later than the lower bound.",
    );
  }

  if (input.after !== undefined) {
    const kind = normalizeTransactionKind(input.after.kind);
    const resourceId = normalizeLedgerUuid(input.after.resource_id);

    // Resolve the anchor in SQL to preserve timestamp precision.
    conditions.push(sql<boolean>`
      (
        activity.created_at,
        activity.kind,
        activity.resource_id
      ) < (
        SELECT
          anchor.created_at,
          anchor.kind,
          anchor.resource_id
        FROM activity AS anchor
        WHERE anchor.kind = ${kind}::text
          AND anchor.resource_id = ${resourceId}::uuid
      )
    `);
  }

  const result = await sql<MerchantTransaction>`
    WITH activity AS NOT MATERIALIZED (
      ${projection}
    )
    SELECT activity.*
    FROM activity
    WHERE ${sql.join(conditions, sql` AND `)}
    ORDER BY
      activity.created_at DESC,
      activity.kind DESC,
      activity.resource_id DESC
    LIMIT ${limit + 1}
  `.execute(db);

  const items = result.rows.slice(0, limit);
  const last = items.at(-1);

  return {
    items,
    next_cursor:
      result.rows.length > limit && last !== undefined
        ? {
            kind: last.kind,
            resource_id: last.resource_id,
          }
        : null,
  };
}