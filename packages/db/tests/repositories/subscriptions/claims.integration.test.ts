import { randomUUID } from "node:crypto";
import { type ControlledTransaction, sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { createDatabase, type Database } from "../../../src/client/index.js";
import {
  lockDueSubscriptions,
  lockNextDueSubscriptionScope,
} from "../../../src/repositories/subscriptions/index.js";

const asOf = new Date("2026-11-12T10:00:00.000Z");
const start = new Date("2026-11-01T10:00:00.000Z");
const end = new Date("2026-12-01T10:00:00.000Z");

describe.skipIf(!process.env.DATABASE_URL)("subscription claim PostgreSQL concurrency", () => {
  const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  afterAll(() => db.destroy());

  async function withFixture(
    merchantCount: number,
    work: (
      begin: () => Promise<ControlledTransaction<Database>>,
      merchantIds: string[],
    ) => Promise<void>,
  ): Promise<void> {
    const schema = "subscription_claim_test_" + randomUUID().replaceAll("-", "");
    const transactions: ControlledTransaction<Database>[] = [];
    await db.schema.createSchema(schema).execute();
    const failures: unknown[] = [];

    try {
      // Copy table structure for claim-query tests. Triggers and foreign keys are
      // covered by the separate invoice integration suite.
      await sql`CREATE TABLE ${sql.id(schema, "merchants")}
        (LIKE public.merchants INCLUDING ALL)`.execute(db);
      await sql`CREATE TABLE ${sql.id(schema, "subscriptions")}
        (LIKE public.subscriptions INCLUDING ALL)`.execute(db);

      const merchantIds = Array.from({ length: merchantCount }, () => randomUUID()).sort();
      await db.transaction().execute(async (trx) => {
        await sql`SET LOCAL search_path TO ${sql.id(schema)}, pg_catalog`.execute(trx);
        for (const merchantId of merchantIds) {
          await trx
            .insertInto("merchants")
            .values({
              id: merchantId,
              type: "auto_entrepreneur",
              status: "approved",
              legal_name: "Claim concurrency fixture",
              display_name: "Claim concurrency fixture",
              ae_number: "AE-" + merchantId.slice(0, 8),
            })
            .execute();
          await trx
            .insertInto("subscriptions")
            .values({
              merchant_id: merchantId,
              mode: "test",
              customer_id: randomUUID(),
              price_id: randomUUID(),
              currency: "MAD",
              billing_anchor_at: start,
              current_period_start: start,
              current_period_end: end,
              next_invoice_at: start,
            })
            .execute();
        }
      });

      async function begin() {
        const trx = await db.startTransaction().setIsolationLevel("read committed").execute();
        transactions.push(trx);
        // Exclude public so a query cannot fall through to application data.
        await sql`SET LOCAL search_path TO ${sql.id(schema)}, pg_catalog`.execute(trx);
        await sql.raw("SET LOCAL lock_timeout = '750ms'").execute(trx);
        await sql.raw("SET LOCAL statement_timeout = '2s'").execute(trx);
        return trx;
      }

      await work(begin, merchantIds);
    } catch (error) {
      failures.push(error);
    } finally {
      const cleanup = await Promise.allSettled(
        transactions.map(async (trx) => {
          if (!trx.isCommitted && !trx.isRolledBack) await trx.rollback().execute();
        }),
      );
      for (const result of cleanup) {
        if (result.status === "rejected") failures.push(result.reason);
      }
      try {
        await db.schema.dropSchema(schema).cascade().execute();
      } catch (error) {
        failures.push(error);
      }
    }

    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) {
      throw new AggregateError(failures, "Subscription claim fixture or cleanup failed.");
    }
  }

  async function claim(trx: ControlledTransaction<Database>) {
    const scope = await lockNextDueSubscriptionScope(trx, { as_of: asOf });
    if (!scope) throw new Error("Expected a due subscription scope");
    const [subscription] = await lockDueSubscriptions(trx, {
      ...scope,
      as_of: asOf,
      limit: 1,
    });
    if (!subscription) throw new Error("Expected a due subscription");
    return { scope, subscription };
  }

  it("lets a second connection claim another merchant while the first is locked", async () => {
    await withFixture(2, async (begin, merchantIds) => {
      const first = await begin();
      const second = await begin();
      const firstClaim = await claim(first);
      const secondClaim = await claim(second);

      expect(firstClaim.scope).toEqual({ merchant_id: merchantIds[0], mode: "test" });
      expect(secondClaim.scope).toEqual({ merchant_id: merchantIds[1], mode: "test" });
      expect(secondClaim.subscription.id).not.toBe(firstClaim.subscription.id);
    });
  });

  it("skips the held merchant and makes its subscription reclaimable after rollback", async () => {
    await withFixture(1, async (begin) => {
      const first = await begin();
      const second = await begin();
      const original = await claim(first);

      expect(await lockNextDueSubscriptionScope(second, { as_of: asOf })).toBeUndefined();
      await first.rollback().execute();

      const reclaimed = await claim(second);
      expect(reclaimed.scope).toEqual(original.scope);
      expect(reclaimed.subscription.id).toBe(original.subscription.id);
    });
  });

  it("does not claim a subscription after the first connection commits its reschedule", async () => {
    await withFixture(1, async (begin) => {
      const first = await begin();
      const second = await begin();
      const original = await claim(first);

      expect(await lockNextDueSubscriptionScope(second, { as_of: asOf })).toBeUndefined();
      await first
        .updateTable("subscriptions")
        .set({ next_invoice_at: end })
        .where("merchant_id", "=", original.scope.merchant_id)
        .where("mode", "=", original.scope.mode)
        .where("id", "=", original.subscription.id)
        .execute();
      await first.commit().execute();

      expect(await lockNextDueSubscriptionScope(second, { as_of: asOf })).toBeUndefined();
    });
  });
});
