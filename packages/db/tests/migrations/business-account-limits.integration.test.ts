import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

describe.skipIf(!adminUrl)("business account limits migration PostgreSQL", () => {
  const name = `business_limits_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const db = createDatabase({ DATABASE_URL: url.href });
  const migrator = new Migrator({ db, provider: migrationProvider });
  const walletId = randomUUID();
  let providerId: number;
  let created = false;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
    const previous = await migrator.migrateTo("0066_recipient_naming");
    if (previous.error) throw previous.error;
    const provider = await db
      .insertInto("payment_providers")
      .values({ code: "limits_backfill", name: "Limits backfill partner" })
      .returning("id")
      .executeTakeFirstOrThrow();
    providerId = provider.id;
    // Historical rows use the pre-profile schema and timestamps. Current
    // repositories deliberately require the profile that this migration adds.
    await db.transaction().execute(async (trx) => {
      await sql`SET LOCAL session_replication_role = replica`.execute(trx);
      const ownerId = randomUUID();
      await sql`INSERT INTO public.users (id, email, password_hash, full_name)
        VALUES (${ownerId}, ${`${ownerId}@fixture.invalid`}, 'synthetic', 'Fixture owner')`.execute(
        trx,
      );
      for (const status of ["opening", "active", "failed"] as const) {
        const merchantId = randomUUID(),
          applicationId = randomUUID();
        await sql`INSERT INTO public.merchants (id, type, status, legal_name, display_name, rc_number)
          VALUES (${merchantId}, 'company', 'approved', 'Fixture SARL', 'Fixture', 'RC-1')`.execute(
          trx,
        );
        if (status === "active") {
          await sql`INSERT INTO public.wallets (id, merchant_id, payment_provider_id)
            VALUES (${walletId}, ${merchantId}, ${providerId})`.execute(trx);
        }
        await sql`INSERT INTO public.account_applications
          (id, merchant_id, payment_provider_id, status, business_type, legal_name,
           registration_number, activity, address_line, city, expected_monthly_volume_minor,
           created_by, submitted_by, provider_application_reference, created_at, updated_at,
           submitted_at, submission_started_at, decided_at)
          VALUES (${applicationId}, ${merchantId}, ${providerId}, 'approved', 'company', 'Fixture SARL',
            'RC-1', 'Retail', '1 Fixture street', 'Rabat', 100000, ${ownerId}, ${ownerId},
            ${`app-${applicationId}`}, '2026-11-01', '2026-11-02',
            '2026-11-01', '2026-11-01', '2026-11-02')`.execute(trx);
        await sql`INSERT INTO public.business_accounts
          (merchant_id, application_id, payment_provider_id, status, wallet_id,
           provider_account_reference, rib_last4, opening_started_at, activated_at, created_at, updated_at)
          VALUES (${merchantId}, ${applicationId}, ${providerId}, ${status}::public.business_account_status,
            ${status === "active" ? walletId : null}::uuid,
            ${status === "active" ? `main-${merchantId}` : null}, ${status === "active" ? "1234" : null},
            '2026-11-02', ${status === "active" ? "2026-11-03" : null}::timestamptz,
            '2026-11-02', '2026-11-03')`.execute(trx);
      }
      const accountId = randomUUID(),
        journalId = randomUUID();
      await sql`INSERT INTO public.ledger_accounts
        (id, code, type, normal_balance, wallet_id)
        VALUES (${accountId}, ${`wallet:${walletId}:available`}, 'merchant_available', 'credit', ${walletId})`.execute(
        trx,
      );
      await sql`INSERT INTO public.account_balances (account_id, balance_minor) VALUES (${accountId}, 25)`.execute(
        trx,
      );
      await sql`INSERT INTO public.ledger_transactions (id, merchant_id, type, idempotency_key, created_by)
        SELECT ${journalId}, merchant_id, 'adjustment', 'backfill-funding', 'system:api'
        FROM public.wallets WHERE id = ${walletId}`.execute(trx);
      await sql`INSERT INTO public.ledger_entries (transaction_id, account_id, direction, amount_minor)
        VALUES (${journalId}, ${accountId}, 'credit', 25)`.execute(trx);
      await sql`INSERT INTO public.ledger_entries (transaction_id, account_id, direction, amount_minor)
        SELECT ${journalId}, id, 'debit', 25 FROM public.ledger_accounts WHERE type = 'adjustments'`.execute(
        trx,
      );
      await sql`UPDATE public.account_balances SET balance_minor = -25
        WHERE account_id IN (SELECT id FROM public.ledger_accounts WHERE type = 'adjustments')`.execute(
        trx,
      );
    });
  }, 30_000);

  afterAll(async () => {
    try {
      await db.destroy();
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
      } finally {
        await admin.end();
      }
    }
  });

  it("backfills opening, active and failed accounts without rewriting their history", async () => {
    const accounts = () =>
      sql<{ row: unknown }>`SELECT to_jsonb(b) - 'limit_profile_id' AS row
      FROM public.business_accounts b ORDER BY id`.execute(db);
    const money = () =>
      sql<{ row: unknown }>`SELECT jsonb_build_object(
      'wallets', (SELECT jsonb_agg(to_jsonb(w) ORDER BY id) FROM public.wallets w),
      'journals', (SELECT jsonb_agg(to_jsonb(t) ORDER BY id) FROM public.ledger_transactions t),
      'entries', (SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM public.ledger_entries e),
      'balances', (SELECT jsonb_agg(to_jsonb(b) ORDER BY account_id) FROM public.account_balances b)
    ) AS row`.execute(db);
    const beforeAccounts = await accounts(),
      beforeMoney = await money();
    const migration = await migrator.migrateTo("0068_wallet_limits_read_only");
    expect(migration.error).toBeUndefined();
    expect((await accounts()).rows).toEqual(beforeAccounts.rows);
    expect((await money()).rows).toEqual(beforeMoney.rows);
    const profile = await db
      .selectFrom("account_limit_profiles")
      .selectAll()
      .where("payment_provider_id", "=", providerId)
      .executeTakeFirstOrThrow();
    expect(profile).toMatchObject({
      max_balance_minor: 1_000_000_000n,
      max_monthly_in_minor: 5_000_000_000n,
      max_single_txn_minor: 100_000_000n,
    });
    // Pre-0071 table name; current repository types use the renamed table.
    const bindings = (
      await sql<{ status: string; limit_profile_id: string }>`
        SELECT status, limit_profile_id FROM public.business_accounts ORDER BY status
      `.execute(db)
    ).rows;
    expect(bindings).toEqual(
      ["opening", "active", "failed"].map((status) => ({ status, limit_profile_id: profile.id })),
    );
    await db
      .transaction()
      .setAccessMode("read only")
      .execute(async (trx) => {
        expect(
          (
            await sql<{
              max_single_txn_minor: bigint;
            }>`SELECT * FROM public.wallet_effective_limits(${walletId}::uuid)`.execute(trx)
          ).rows[0]?.max_single_txn_minor,
        ).toBe(100_000_000n);
      });
    const replay = await migrator.migrateTo("0068_wallet_limits_read_only");
    expect(replay.error).toBeUndefined();
    expect(replay.results).toEqual([]);
  });

  it("rejects invalid or duplicate provider policies", async () => {
    for (const max of [0n, -1n]) {
      await expect(
        db
          .updateTable("account_limit_profiles")
          .set({ max_single_txn_minor: max })
          .where("payment_provider_id", "=", providerId)
          .execute(),
      ).rejects.toMatchObject({ code: "23514" });
    }
    await expect(
      db
        .insertInto("account_limit_profiles")
        .values({
          payment_provider_id: providerId,
          currency: "MAD",
          max_balance_minor: 1n,
          max_monthly_in_minor: 1n,
          max_single_txn_minor: 1n,
        })
        .execute(),
    ).rejects.toMatchObject({ code: "23505" });
  });
});
