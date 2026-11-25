import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

describe.skipIf(!adminUrl)("registered storage migration PostgreSQL", () => {
  const name = `storage_provider_${randomUUID().replaceAll("-", "")}`;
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
    const result = await migrator.migrateTo("0054_remove_env_mode");
    if (result.error) throw result.error;
    await sql`
      INSERT INTO public.merchants (id, type, status, legal_name, display_name)
      VALUES (${merchantId}, 'auto_entrepreneur', 'draft', 'Storage fixture', 'Storage fixture')
    `.execute(db);
  });

  afterAll(async () => {
    await db.destroy();
    try {
      if (created) await admin.query(`DROP DATABASE "${name}"`);
    } finally {
      await admin.end();
    }
  });

  it("applies 0055 through the provider, preserves existing data and records execution once", async () => {
    const first = await migrator.migrateTo("0055_storage_files");
    if (first.error) throw first.error;
    expect(first.results).toEqual([
      { migrationName: "0055_storage_files", direction: "Up", status: "Success" },
    ]);
    const relation = await sql<{ name: string | null }>`
      SELECT to_regclass('public.storage_files')::text AS name
    `.execute(db);
    expect(relation.rows[0]?.name).toBe("storage_files");
    const merchants = await sql<{ id: string }>`
      SELECT id FROM public.merchants WHERE id = ${merchantId}
    `.execute(db);
    expect(merchants.rows).toEqual([{ id: merchantId }]);
    const before = await migrator.getMigrations();
    const applied = before.filter((migration) => migration.name === "0055_storage_files");
    expect(applied).toHaveLength(1);
    expect(applied[0]?.executedAt).toBeInstanceOf(Date);

    const second = await migrator.migrateTo("0055_storage_files");
    if (second.error) throw second.error;
    expect(second.results).toEqual([]);
    expect(await migrator.getMigrations()).toEqual(before);
  });
});
