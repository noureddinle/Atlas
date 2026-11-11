import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { createDatabase, withTransaction } from "../../src/client/index.js";

describe.skipIf(!process.env.DATABASE_URL)("PostgreSQL integration", () => {
  const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  afterAll(() => db.destroy());
  it("round trips BIGINT money as bigint without losing precision", async () => {
    const result = await sql<{
      amount: bigint;
    }>`select 900719925474099399::bigint as amount`.execute(db);
    expect(result.rows[0]?.amount).toBe(900719925474099399n);
  });
  it("commits on success and rolls back when the callback throws", async () => {
    // A session-local table on one reserved connection; no application rows are touched.
    await db.connection().execute(async (connection) => {
      await sql`create temporary table transaction_probe (value integer)`.execute(connection);
      await withTransaction(connection, async (trx) => {
        await sql`insert into transaction_probe values (1)`.execute(trx);
      });
      await expect(
        withTransaction(connection, async (trx) => {
          await sql`insert into transaction_probe values (2)`.execute(trx);
          throw new Error("synthetic rollback");
        }),
      ).rejects.toThrow("synthetic rollback");
      const result = await sql<{ value: number }>`select value from transaction_probe`.execute(
        connection,
      );
      expect(result.rows).toEqual([{ value: 1 }]);
      await sql`drop table transaction_probe`.execute(connection);
    });
  });
});
