import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

describe.skipIf(!adminUrl)("chat run naming migration PostgreSQL", () => {
  const name = `chat_naming_${randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2_000 });
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const db = createDatabase({ DATABASE_URL: url.href });
  const migrator = new Migrator({ db, provider: migrationProvider });
  const listener = new Client({ connectionString: url.href, connectionTimeoutMillis: 2_000 });
  const hints: unknown[] = [];
  const merchantId = randomUUID();
  const userId = randomUUID();
  const sessionId = randomUUID();
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  let before: Record<string, unknown>[] = [];
  let tableOid: number | undefined;
  let created = false;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
    const migration = await migrator.migrateTo("0050_subscription_resource_notifications");
    expect(migration.error).toBeUndefined();
    await sql`
      INSERT INTO public.merchants (id, type, status, legal_name, display_name, ae_number)
      VALUES (${merchantId}, 'auto_entrepreneur', 'approved', 'Chat fixture', 'Chat fixture', ${`AE-${merchantId}`});
    `.execute(db);
    await sql`
      INSERT INTO public.users (id, email, password_hash, full_name)
      VALUES (${userId}, ${`${userId}@example.invalid`}, 'synthetic-unused', 'Chat fixture');
    `.execute(db);
    await sql`
      INSERT INTO public.assistant_jobs
        (id, merchant_id, mode, user_id, session_id, request_encrypted)
      VALUES (${ids[0]}, ${merchantId}, 'test', ${userId}, ${sessionId}, 'previous-request');
    `.execute(db);
    await sql`
      INSERT INTO public.assistant_jobs
        (id, merchant_id, mode, user_id, session_id, request_encrypted,
         status, failure_code, completed_at)
      VALUES (${ids[1]}, ${merchantId}, 'test', ${userId}, ${sessionId}, 'failed-request',
        'failed', 'assistant_unavailable', statement_timestamp());
    `.execute(db);
    await sql`
      INSERT INTO public.assistant_jobs
        (id, merchant_id, mode, user_id, session_id, request_encrypted,
         status, attempts, started_at, completed_at, result_encrypted)
      VALUES (${ids[2]}, ${merchantId}, 'test', ${userId}, ${sessionId}, 'completed-request',
        'succeeded', 1, statement_timestamp(), statement_timestamp(), 'previous-result');
    `.execute(db);
    before = (
      await sql<Record<string, unknown>>`SELECT * FROM public.assistant_jobs ORDER BY id`.execute(
        db,
      )
    ).rows;
    tableOid = (
      await sql<{
        oid: number;
      }>`SELECT 'public.assistant_jobs'::regclass::oid::integer AS oid`.execute(db)
    ).rows[0]?.oid;
    await listener.connect();
    listener.on("notification", ({ payload }) => hints.push(JSON.parse(payload ?? "null")));
    await listener.query("LISTEN resource_changes_v1");
  }, 30_000);

  afterAll(async () => {
    await listener.end();
    await db.destroy();
    try {
      if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    } finally {
      await admin.end();
    }
  });

  it("renames the existing relation in place and preserves encrypted records", async () => {
    expect((await migrator.migrateTo("0051_chat_runs_naming")).error).toBeUndefined();
    const rows = (
      await sql<Record<string, unknown>>`SELECT * FROM public.chat_runs ORDER BY id`.execute(db)
    ).rows;
    expect(rows).toEqual(
      before.map((row) => ({
        ...row,
        failure_code:
          row.failure_code === "assistant_unavailable" ? "chat_unavailable" : row.failure_code,
      })),
    );
    expect(
      (
        await sql<{
          oid: number;
        }>`SELECT 'public.chat_runs'::regclass::oid::integer AS oid`.execute(db)
      ).rows[0]?.oid,
    ).toBe(tableOid);
    const names = (
      await sql<{ name: string }>`
      SELECT conname AS name FROM pg_catalog.pg_constraint WHERE conrelid = 'public.chat_runs'::regclass
      UNION ALL
      SELECT c.relname AS name FROM pg_catalog.pg_index AS i
      JOIN pg_catalog.pg_class AS c ON c.oid = i.indexrelid
      WHERE i.indrelid = 'public.chat_runs'::regclass
    `.execute(db)
    ).rows.map((row) => row.name);
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((name) => name.startsWith("chat_runs_"))).toBe(true);
  });

  it("publishes scoped chat-run hints only after commit and retains lifecycle guards", async () => {
    hints.length = 0;
    await expect(
      sql`UPDATE public.chat_runs SET status = 'running' WHERE id = ${ids[0]}`.execute(db),
    ).rejects.toThrow();
    await db.transaction().execute(async (trx) => {
      await sql`
        UPDATE public.chat_runs SET status = 'running', attempts = 1,
          started_at = statement_timestamp(), lease_token = ${randomUUID()},
          lease_expires_at = statement_timestamp() + interval '5 minutes'
        WHERE id = ${ids[0]}
      `.execute(trx);
      expect(hints).toEqual([]);
    });
    await vi.waitFor(() =>
      expect(hints).toEqual([
        {
          version: 1,
          resource: "chat_run",
          merchantId,
          mode: "test",
          resourceId: ids[0],
        },
      ]),
    );
    hints.length = 0;
    await sql`UPDATE public.chat_runs SET updated_at = statement_timestamp() WHERE id = ${ids[0]}`.execute(
      db,
    );
    await expect(
      db.transaction().execute(async (trx) => {
        await sql`UPDATE public.chat_runs SET attempts = 2 WHERE id = ${ids[0]}`.execute(trx);
        throw new Error("rollback fixture");
      }),
    ).rejects.toThrow("rollback fixture");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(hints).toEqual([]);
  });

  it("rolls back and reapplies without losing request/result data", async () => {
    const current = (
      await sql<Record<string, unknown>>`SELECT * FROM public.chat_runs ORDER BY id`.execute(db)
    ).rows;
    const rollback = await migrator.migrateDown();
    expect(rollback.error).toBeUndefined();
    expect(rollback.results).toEqual([
      {
        migrationName: "0051_chat_runs_naming",
        direction: "Down",
        status: "Success",
      },
    ]);
    expect(
      (
        await sql<Record<string, unknown>>`SELECT * FROM public.assistant_jobs ORDER BY id`.execute(
          db,
        )
      ).rows,
    ).toEqual(
      current.map((row) => ({
        ...row,
        failure_code:
          row.failure_code === "chat_unavailable" ? "assistant_unavailable" : row.failure_code,
      })),
    );
    expect((await migrator.migrateTo("0051_chat_runs_naming")).error).toBeUndefined();
    expect(
      (await sql<Record<string, unknown>>`SELECT * FROM public.chat_runs ORDER BY id`.execute(db))
        .rows,
    ).toEqual(current);
  });
});
