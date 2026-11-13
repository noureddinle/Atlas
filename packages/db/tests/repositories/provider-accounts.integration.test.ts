import { randomUUID } from "node:crypto";
import { sql, type Transaction } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import type { Database } from "../../src/client/types.js";
import {
  changeProviderAccountStatus,
  createProviderAccount,
  findActiveProviderAccount,
  findProviderAccount,
  findProviderAccountCredentials,
  listProviderAccounts,
  lockActiveProviderAccount,
  rotateProviderAccountCredentials,
} from "../../src/repositories/provider-accounts/index.js";

class Rollback extends Error {}

describe.skipIf(!process.env.DATABASE_URL)("provider accounts PostgreSQL", () => {
  const db = createDatabase({ DATABASE_URL: process.env.DATABASE_URL ?? "" });
  afterAll(() => db.destroy());

  async function inRollback(work: (trx: Transaction<Database>) => Promise<void>) {
    try {
      await db.transaction().execute(async (trx) => {
        await work(trx);
        throw new Rollback();
      });
    } catch (error) {
      if (!(error instanceof Rollback)) throw error;
    }
  }

  async function seed(trx: Transaction<Database>) {
    const merchantId = randomUUID();
    const otherMerchantId = randomUUID();
    for (const id of [merchantId, otherMerchantId]) {
      await trx
        .insertInto("merchants")
        .values({
          id,
          type: "auto_entrepreneur",
          status: "approved",
          legal_name: "Provider account fixture",
          display_name: "Provider account fixture",
          ae_number: `AE-${id}`,
        })
        .execute();
    }
    const provider = await trx
      .insertInto("payment_providers")
      .values({
        code: `provider_${randomUUID().replaceAll("-", "")}`,
        name: "Provider account fixture",
        active: true,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return {
      scope: { merchant_id: merchantId, payment_provider_id: provider.id, mode: "test" as const },
      otherMerchantId,
    };
  }

  it("retains merchant/mode scope, credential projections and compare-and-swap rotation", async () => {
    await inRollback(async (trx) => {
      const { scope, otherMerchantId } = await seed(trx);
      const original = Buffer.from("synthetic-original-envelope");
      const rotated = Buffer.from("synthetic-rotated-envelope");
      const account = await createProviderAccount(trx, {
        ...scope,
        external_merchant_id: "EXTERNAL-TEST",
        credentials_encrypted: original,
      });
      expect(account?.active).toBe(false);
      expect(account).not.toHaveProperty("credentials_encrypted");
      expect(await findActiveProviderAccount(trx, scope)).toBeUndefined();
      expect(
        await createProviderAccount(trx, { ...scope, external_merchant_id: "DUPLICATE" }),
      ).toBeUndefined();
      expect(
        await changeProviderAccountStatus(trx, { ...scope, expected_active: false, active: true }),
      ).toMatchObject({ id: account?.id, active: true });
      expect(await lockActiveProviderAccount(trx, scope)).toMatchObject({ id: account?.id });
      expect(
        await findProviderAccount(trx, { ...scope, merchant_id: otherMerchantId }),
      ).toBeUndefined();
      expect(await findProviderAccount(trx, { ...scope, mode: "live" })).toBeUndefined();
      expect(await findProviderAccountCredentials(trx, scope)).toMatchObject({
        credentials_encrypted: original,
      });
      expect(
        await rotateProviderAccountCredentials(trx, {
          ...scope,
          expected_credentials_encrypted: original,
          credentials_encrypted: rotated,
        }),
      ).toMatchObject({ id: account?.id });
      expect(
        await rotateProviderAccountCredentials(trx, {
          ...scope,
          expected_credentials_encrypted: original,
          credentials_encrypted: Buffer.from("stale-overwrite"),
        }),
      ).toBeUndefined();
      expect(await findProviderAccountCredentials(trx, scope)).toMatchObject({
        credentials_encrypted: rotated,
      });
      expect((await listProviderAccounts(trx, scope)).items).toEqual([
        await findProviderAccount(trx, scope),
      ]);

      await trx
        .updateTable("payment_providers")
        .set({ active: false })
        .where("id", "=", scope.payment_provider_id)
        .execute();
      expect(await findActiveProviderAccount(trx, scope)).toBeUndefined();
    });
  });

  it("keeps payment routing immutable through the refreshed SQL guard", async () => {
    await inRollback(async (trx) => {
      const { scope } = await seed(trx);
      const account = await createProviderAccount(trx, {
        ...scope,
        external_merchant_id: "ROUTING-TEST",
      });
      if (!account) throw new Error("Provider account fixture was not created");
      const wallet = await trx
        .insertInto("wallets")
        .values({
          ...scope,
          tier: "level_1",
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      const payment = await trx
        .insertInto("payments")
        .values({
          ...scope,
          provider_account_id: account.id,
          wallet_id: wallet.id,
          amount_minor: 1000n,
          order_ref: `RENAME-${randomUUID()}`,
          idempotency_key: `rename:${randomUUID()}`,
          request_hash: "a".repeat(64),
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      await trx
        .insertInto("payment_events")
        .values({
          payment_id: payment.id,
          payment_version: 0,
          from_status: null,
          to_status: "created",
          source: "api",
        })
        .execute();
      // Deferred history must pass before checking the routing mutation itself.
      await sql`SET CONSTRAINTS ALL IMMEDIATE`.execute(trx);
      await expect(
        trx
          .updateTable("payments")
          .set({ provider_account_id: null })
          .where("id", "=", payment.id)
          .execute(),
      ).rejects.toMatchObject({ code: "23514" });
    });
  });

  it("has no stale table/column references in public SQL guards", async () => {
    const { rows } = await sql<{ name: string }>`
      SELECT p.proname AS name FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.prokind = 'f'
        AND (strpos(p.prosrc, 'merchant_payment_provider_accounts') > 0
          OR strpos(p.prosrc, 'merchant_payment_provider_account_id') > 0)
    `.execute(db);
    expect(rows).toEqual([]);
    const columns = await sql<{ table_name: string }>`
      SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name = 'provider_account_id'
      ORDER BY table_name
    `.execute(db);
    expect(columns.rows.map((row) => row.table_name)).toEqual([
      "account_verifications",
      "payments",
      "payouts",
      "refunds",
      "settlements",
    ]);
  });
});
