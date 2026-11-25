import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

describe.skipIf(!adminUrl)("registered earmarks migration PostgreSQL", () => {
  const name = `earmarks_provider_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const db = createDatabase({ DATABASE_URL: url.href });
  const migrator = new Migrator({ db, provider: migrationProvider });
  const merchantId = randomUUID();
  let created = false;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
    const result = await migrator.migrateTo("0055_storage_files");
    if (result.error) throw result.error;
    await sql`
      INSERT INTO public.merchants (id, type, status, legal_name, display_name)
      VALUES (${merchantId}, 'auto_entrepreneur', 'draft', 'Earmarks fixture', 'Earmarks fixture')
    `.execute(db);
  }, 30_000);

  afterAll(async () => {
    try {
      await db.destroy();
    } finally {
      try {
        if (created) await admin.query(`DROP DATABASE "${name}"`);
      } finally {
        await admin.end();
      }
    }
  });

  it("applies once, preserves existing data and refuses rollback", async () => {
    const first = await migrator.migrateTo("0056_earmarks");
    if (first.error) throw first.error;
    expect(first.results).toEqual([
      { migrationName: "0056_earmarks", direction: "Up", status: "Success" },
    ]);

    const relations = await sql<{ earmarks: string | null; history: string | null }>`
      SELECT
        to_regclass('public.earmarks')::text AS earmarks,
        to_regclass('public.earmark_events')::text AS history
    `.execute(db);
    expect(relations.rows).toEqual([{ earmarks: "earmarks", history: "earmark_events" }]);

    const merchants = await sql<{ id: string }>`
      SELECT id FROM public.merchants WHERE id = ${merchantId}
    `.execute(db);
    expect(merchants.rows).toEqual([{ id: merchantId }]);

    const permissions = await sql<{ enumlabel: string }>`
      SELECT enumlabel FROM pg_enum
      WHERE enumtypid = 'public.api_key_permission'::regtype
        AND enumlabel IN ('earmarks:read', 'earmarks:write')
      ORDER BY enumlabel
    `.execute(db);
    expect(permissions.rows).toEqual([
      { enumlabel: "earmarks:read" },
      { enumlabel: "earmarks:write" },
    ]);

    const before = await migrator.getMigrations();
    const applied = before.filter((migration) => migration.name === "0056_earmarks");
    expect(applied).toHaveLength(1);
    expect(applied[0]?.executedAt).toBeInstanceOf(Date);

    const second = await migrator.migrateTo("0056_earmarks");
    if (second.error) throw second.error;
    expect(second.results).toEqual([]);
    expect(await migrator.getMigrations()).toEqual(before);

    const rollback = await migrator.migrateDown();
    expect(rollback.error).toMatchObject({ message: expect.stringContaining("forward-only") });
    expect(await migrator.getMigrations()).toEqual(before);
  });
});
