import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, withTransaction } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";
import { findAccount } from "../../src/repositories/accounts/queries.js";
import {
  findMainAccountOpeningById,
  listRecoverableMainAccountOpenings,
  rejectMainAccountOpeningBeforeDispatch,
} from "../../src/repositories/main-account-openings/index.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

describe.skipIf(!adminUrl)("account naming migration PostgreSQL", () => {
  const name = `account_naming_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const db = createDatabase({ DATABASE_URL: url.href });
  const migrator = new Migrator({ db, provider: migrationProvider });
  const walletId = randomUUID();
  const openings = {
    opening: { merchantId: randomUUID(), id: randomUUID() },
    active: { merchantId: randomUUID(), id: randomUUID() },
    failed: { merchantId: randomUUID(), id: randomUUID() },
  };
  let created = false;

  const objectIds = () =>
    sql<{ kind: string; oid: string }>`
    SELECT 'relation' AS kind, c.oid::text AS oid
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'i', 'S')
    UNION ALL
    SELECT 'constraint', c.oid::text
    FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE n.nspname = 'public'
    UNION ALL
    SELECT 'function', p.oid::text
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
    UNION ALL
    SELECT 'trigger', t.oid::text
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND NOT t.tgisinternal
    UNION ALL
    SELECT 'enum', t.oid::text
    FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typtype = 'e'
    ORDER BY kind, oid
  `.execute(db);

  const history = () =>
    sql<{ row: unknown }>`SELECT jsonb_build_object(
      'audit', (SELECT jsonb_agg(to_jsonb(a) ORDER BY id) FROM public.audit_logs a),
      'events', (SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM public.events e)
    ) AS row`.execute(db);

  const limits = async (accessMode: "read only" | "read write") =>
    db
      .transaction()
      .setAccessMode(accessMode)
      .execute(
        async (trx) =>
          (
            await sql<{ description: string }>`
              SELECT * FROM public.wallet_effective_limits(${walletId}::uuid)
            `.execute(trx)
          ).rows,
      );

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
    const result = await migrator.migrateTo("0070_event_bus_relay");
    if (result.error) throw result.error;

    // Seed the pre-rename schema through SQL rather than current repository types.
    await db.transaction().execute(async (trx) => {
      await sql`SET LOCAL session_replication_role = replica`.execute(trx);
      const providerId = (
        await sql<{ id: number }>`
          INSERT INTO public.payment_providers (code, name)
          VALUES ('naming_partner', 'Naming partner') RETURNING id
        `.execute(trx)
      ).rows[0]?.id;
      const profileId = (
        await sql<{ id: string }>`
          INSERT INTO public.account_limit_profiles
            (payment_provider_id, currency, max_balance_minor, max_monthly_in_minor,
             max_single_txn_minor)
          VALUES (${providerId}, 'MAD', 700000, 800000, 90000) RETURNING id
        `.execute(trx)
      ).rows[0]?.id;
      const ownerId = randomUUID();
      await sql`INSERT INTO public.users (id, email, password_hash, full_name)
        VALUES (${ownerId}, ${`${ownerId}@fixture.invalid`}, 'synthetic', 'Fixture owner')`.execute(
        trx,
      );

      for (const status of ["opening", "active", "failed"] as const) {
        const { merchantId, id } = openings[status];
        const applicationId = randomUUID();
        const claimed = status !== "opening";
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
          VALUES (${applicationId}, ${merchantId}, ${providerId}, 'approved', 'company',
            'Fixture SARL', 'RC-1', 'Retail', '1 Fixture street', 'Rabat', 100000, ${ownerId},
            ${ownerId}, ${`app-${applicationId}`}, '2026-11-01', '2026-11-02',
            '2026-11-01', '2026-11-01', '2026-11-02')`.execute(trx);
        await sql`INSERT INTO public.business_accounts
          (id, merchant_id, application_id, payment_provider_id, limit_profile_id, status,
           wallet_id, provider_account_reference, rib_last4, opening_started_at, activated_at,
           created_at, updated_at)
          VALUES (${id}, ${merchantId}, ${applicationId}, ${providerId}, ${profileId},
            ${status}::public.business_account_status,
            ${status === "active" ? walletId : null}::uuid,
            ${claimed ? `main-${merchantId}` : null}, ${status === "active" ? "1234" : null},
            ${claimed ? "2026-11-02" : null}::timestamptz,
            ${status === "active" ? "2026-11-03" : null}::timestamptz,
            '2026-11-02', '2026-11-03')`.execute(trx);
      }

      // Historical rows keep their recorded names; the migration must not rewrite them.
      const { merchantId, id } = openings.active;
      await sql`INSERT INTO public.audit_logs (actor, merchant_id, action, target)
        VALUES ('worker:process-business-account-opening', ${merchantId},
          'business_account.activated', ${`business_account:${id}`})`.execute(trx);
      await sql`INSERT INTO public.events (merchant_id, type, data, published_at, relayed_at)
        VALUES (${merchantId}, 'account_application.approved',
          ${JSON.stringify({ accountApplication: { businessAccount: { id, status: "active" } } })}::jsonb,
          now(), now())`.execute(trx);
    });
    await sql`GRANT SELECT ON public.business_accounts TO PUBLIC`.execute(db);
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

  it("renames openings in place, preserving rows, grants, history, limits and guards", async () => {
    const beforeObjects = await objectIds();
    const before = await sql<{ row: unknown; acl: string | null }>`
      SELECT to_jsonb(b) AS row, (SELECT relacl::text FROM pg_class
        WHERE oid = 'public.business_accounts'::regclass) AS acl
      FROM public.business_accounts b ORDER BY id
    `.execute(db);
    const beforeHistory = await history();
    const beforeLimits = await limits("read write");
    expect(beforeLimits[0]).toMatchObject({ max_single_txn_minor: 90_000n });

    const migrated = await migrator.migrateTo("0071_account_naming");
    expect(migrated.error).toBeUndefined();

    expect((await objectIds()).rows).toEqual(beforeObjects.rows);
    const after = await sql<{ row: unknown; acl: string | null }>`
      SELECT to_jsonb(m) AS row, (SELECT relacl::text FROM pg_class
        WHERE oid = 'public.main_account_openings'::regclass) AS acl
      FROM public.main_account_openings m ORDER BY id
    `.execute(db);
    expect(after.rows).toEqual(before.rows);
    expect(after.rows[0]?.acl).toContain("=r/");
    expect((await history()).rows).toEqual(beforeHistory.rows);
    const renamedLimits = beforeLimits.map((row) => ({
      ...row,
      description: "Main account limits",
    }));
    expect(await limits("read write")).toEqual(renamedLimits);
    expect(await limits("read only")).toEqual(renamedLimits);

    const legacy = await sql<Record<string, string | null>>`
      SELECT to_regclass('public.business_accounts')::text AS table_name,
        to_regtype('public.business_account_status')::text AS type_name,
        to_regprocedure('public.business_accounts_guard_lifecycle()')::text AS guard
    `.execute(db);
    expect(legacy.rows[0]).toEqual({ table_name: null, type_name: null, guard: null });

    // Completed openings stay immutable and history cannot be removed.
    await expect(
      sql`UPDATE public.main_account_openings SET rib_last4 = '9999'
        WHERE id = ${openings.active.id}`.execute(db),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      sql`DELETE FROM public.main_account_openings WHERE id = ${openings.failed.id}`.execute(db),
    ).rejects.toMatchObject({ code: "23514" });

    // Current repositories read and transition the migrated rows.
    const { merchantId, id } = openings.opening;
    expect(
      await findAccount(db, { merchant_id: openings.active.merchantId, account_id: walletId }),
    ).toMatchObject({ kind: "main", main_account_opening_id: openings.active.id });
    expect(
      await listRecoverableMainAccountOpenings(db, { stale_before: new Date("2026-12-01") }),
    ).toEqual([{ main_account_opening_id: id, merchant_id: merchantId }]);
    const rejected = await withTransaction(db, (trx) =>
      rejectMainAccountOpeningBeforeDispatch(trx, {
        merchant_id: merchantId,
        main_account_opening_id: id,
        actor: { kind: "worker", name: "process-main-account-opening" },
      }),
    );
    expect(rejected).toMatchObject({ replayed: false, main_account_opening: { status: "failed" } });
    expect(
      await findMainAccountOpeningById(db, {
        merchant_id: merchantId,
        main_account_opening_id: id,
      }),
    ).toMatchObject({ status: "failed", opening_started_at: null });
    const audit = await db
      .selectFrom("audit_logs")
      .select(["actor", "action", "target"])
      .where("merchant_id", "=", merchantId)
      .execute();
    expect(audit).toEqual([
      {
        actor: "worker:process-main-account-opening",
        action: "main_account_opening.failed",
        target: `main_account_opening:${id}`,
      },
    ]);

    expect((await migrator.migrateTo("0071_account_naming")).results).toEqual([]);
  });
});
