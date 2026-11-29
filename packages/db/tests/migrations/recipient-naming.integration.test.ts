import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, withTransaction } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";
import { confirmRecipient } from "../../src/repositories/recipients/challenges.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

describe.skipIf(!adminUrl)("recipient naming migration PostgreSQL", () => {
  const name = `recipient_naming_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const db = createDatabase({ DATABASE_URL: url.href });
  const migrator = new Migrator({ db, provider: migrationProvider });
  const merchantId = randomUUID();
  const userId = randomUUID();
  const recipientId = randomUUID();
  const tokenHash = randomBytes(32);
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
    ORDER BY kind, oid
  `.execute(db);

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
    const result = await migrator.migrateTo("0065_ledger_reference_indexes");
    if (result.error) throw result.error;
    await sql`
      INSERT INTO public.merchants (id, type, legal_name, display_name)
      VALUES (${merchantId}, 'company', 'Recipient fixture SARL', 'Recipient fixture')
    `.execute(db);
    await sql`
      INSERT INTO public.users (id, email, password_hash, full_name)
      VALUES (${userId}, ${`${userId}@fixture.invalid`}, 'synthetic', 'Fixture owner')
    `.execute(db);
    await sql`
      INSERT INTO public.merchant_members (merchant_id, user_id, role)
      VALUES (${merchantId}, ${userId}, 'owner')
    `.execute(db);
    // Seed the pre-rename schema through SQL rather than current repository types.
    await sql`
      INSERT INTO public.accounts
        (id, merchant_id, holder_name, display_name, rib_encrypted, rib_last4)
      VALUES (${recipientId}, ${merchantId}, 'Fixture holder', 'Supplier',
        ${Buffer.from("unchanged-ciphertext")}, '1234')
    `.execute(db);
    await sql`
      INSERT INTO public.recipient_confirmation_challenges
        (merchant_id, recipient_id, user_id, token_hash, recipient_hash, expires_at)
      SELECT ${merchantId}, a.id, ${userId}, ${tokenHash},
        public.recipient_confirmation_hash(a), clock_timestamp() + interval '10 minutes'
      FROM public.accounts a WHERE a.id = ${recipientId}
    `.execute(db);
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

  it("preserves object identities, ciphertext, hashes and an existing confirmation challenge", async () => {
    const beforeObjects = await objectIds();
    const before = await sql<{ row: Record<string, unknown>; hash: Buffer }>`
      SELECT to_jsonb(a) AS row, public.recipient_confirmation_hash(a) AS hash
      FROM public.accounts a WHERE a.id = ${recipientId}
    `.execute(db);
    const migrated = await migrator.migrateTo("0066_recipient_naming");
    expect(migrated.error).toBeUndefined();
    expect((await objectIds()).rows).toEqual(beforeObjects.rows);
    const after = await sql<{ row: Record<string, unknown>; hash: Buffer }>`
      SELECT to_jsonb(r) AS row, public.recipient_confirmation_hash(r) AS hash
      FROM public.recipients r WHERE r.id = ${recipientId}
    `.execute(db);
    expect(after.rows).toEqual(before.rows);
    const legacy = await sql<{ recipient: string | null; verification: string | null }>`
      SELECT to_regclass('public.accounts')::text AS recipient,
        to_regclass('public.account_verifications')::text AS verification
    `.execute(db);
    expect(legacy.rows[0]).toEqual({ recipient: null, verification: null });

    const confirmed = await withTransaction(db, (trx) =>
      confirmRecipient(trx, {
        merchant_id: merchantId,
        recipient_id: recipientId,
        user_id: userId,
        token_hash: tokenHash,
        actor: { kind: "user", id: userId },
      }),
    );
    expect(confirmed.recipient).toMatchObject({ id: recipientId, recipient_status: "active" });
    expect((await migrator.migrateTo("0066_recipient_naming")).results).toEqual([]);
  });
});
