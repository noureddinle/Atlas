import { randomUUID } from "node:crypto";
import type { ControlledTransaction, Insertable } from "kysely";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDatabase, type Database } from "../../../src/client/index.js";
import { migrationProvider } from "../../../src/migrations/provider.js";
import { pruneIdempotencyKeys } from "../../../src/repositories/idempotency/index.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;
const DAY_MS = 24 * 60 * 60_000;

describe.skipIf(!adminUrl)("idempotency pruning PostgreSQL", () => {
  // Pruning is global, so use a child database rather than application data.
  const name = `idempotency_prune_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const db = createDatabase({ DATABASE_URL: url.href });
  const merchantA = randomUUID();
  const merchantB = randomUUID();
  const userId = randomUUID();
  let created = false;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
    const { error } = await new Migrator({ db, provider: migrationProvider }).migrateToLatest();
    if (error) throw error;
    await db
      .insertInto("merchants")
      .values(
        [merchantA, merchantB].map((id) => ({
          id,
          type: "auto_entrepreneur" as const,
          status: "approved" as const,
          legal_name: "Cleanup fixture",
          display_name: "Cleanup fixture",
          ae_number: `AE-${id}`,
        })),
      )
      .execute();
    await db
      .insertInto("users")
      .values({
        id: userId,
        email: `${userId}@example.invalid`,
        full_name: "Cleanup fixture",
        password_hash: "synthetic-unused-password-hash",
      })
      .execute();
  }, 30_000);

  beforeEach(async () => {
    await db.deleteFrom("idempotency_keys").execute();
  });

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

  function row(
    key: string,
    overrides: Partial<Insertable<Database["idempotency_keys"]>> = {},
  ): Insertable<Database["idempotency_keys"]> {
    return {
      merchant_id: merchantA,
      user_id: null,
      key,
      request_method: "POST",
      request_path: "/cleanup-fixture",
      request_hash: "a".repeat(64),
      response_code: 200,
      response_body: { ok: true },
      created_at: new Date(Date.now() - 2 * DAY_MS),
      locked_at: null,
      lock_token: null,
      ...overrides,
    };
  }

  function prune(limit?: number, retention_seconds?: number) {
    return db.transaction().execute((trx) =>
      pruneIdempotencyKeys(trx, {
        ...(limit === undefined ? {} : { limit }),
        ...(retention_seconds === undefined ? {} : { retention_seconds }),
      }),
    );
  }

  async function keys() {
    return (await db.selectFrom("idempotency_keys").select("key").orderBy("key").execute()).map(
      (item) => item.key,
    );
  }

  it("returns zero when there are no expired keys", async () => {
    expect(await prune()).toBe(0n);
  });

  it("removes expired merchant and user response caches while preserving recent results", async () => {
    await db
      .insertInto("idempotency_keys")
      .values([
        row("expired-merchant-a"),
        row("expired-merchant-b", { merchant_id: merchantB }),
        row("expired-user", { merchant_id: null, user_id: userId }),
        row("recent", { created_at: new Date(Date.now() - 60 * 60_000) }),
        row("less-than-24-hours", { created_at: new Date(Date.now() - 23 * 60 * 60_000) }),
      ])
      .execute();
    expect(await prune()).toBe(3n);
    expect(await keys()).toEqual(["less-than-24-hours", "recent"]);
  });

  it.each([
    ["fresh", 0],
    ["past the HTTP takeover timeout", 2 * 60_000],
    ["within retention", 12 * 60 * 60_000],
  ])("preserves an expired record with a %s lock", async (_label, lockAgeMs) => {
    await db
      .insertInto("idempotency_keys")
      .values(
        row("held", {
          response_code: null,
          response_body: null,
          lock_token: randomUUID(),
          locked_at: new Date(Date.now() - lockAgeMs),
        }),
      )
      .execute();
    const before = await db.selectFrom("idempotency_keys").selectAll().execute();
    expect(await prune()).toBe(0n);
    expect(await db.selectFrom("idempotency_keys").selectAll().execute()).toEqual(before);
  });

  it("reclaims an abandoned record only after both record and lock exceed retention", async () => {
    await db
      .insertInto("idempotency_keys")
      .values(
        row("abandoned", {
          response_code: null,
          response_body: null,
          lock_token: randomUUID(),
          locked_at: new Date(Date.now() - 2 * DAY_MS),
        }),
      )
      .execute();
    expect(await prune()).toBe(1n);
    expect(await keys()).toEqual([]);
  });

  it("does not prune a recent record even if its lock timestamp is old", async () => {
    await db
      .insertInto("idempotency_keys")
      .values(
        row("recent-record", {
          created_at: new Date(Date.now() - 60 * 60_000),
          locked_at: new Date(Date.now() - 2 * DAY_MS),
          lock_token: randomUUID(),
          response_code: null,
          response_body: null,
        }),
      )
      .execute();
    expect(await prune()).toBe(0n);
    expect(await keys()).toEqual(["recent-record"]);
  });

  it("honors the minimum supported retention without changing the 24-hour default", async () => {
    await db
      .insertInto("idempotency_keys")
      .values(
        row("two-hours-old", {
          created_at: new Date(Date.now() - 2 * 60 * 60_000),
        }),
      )
      .execute();
    expect(await prune()).toBe(0n);
    expect(await prune(100, 3600)).toBe(1n);
    expect(await keys()).toEqual([]);
  });

  it("honors the maximum supported retention", async () => {
    await db
      .insertInto("idempotency_keys")
      .values([
        row("two-days-old"),
        row("31-days-old", { created_at: new Date(Date.now() - 31 * DAY_MS) }),
      ])
      .execute();
    expect(await prune(100, 30 * 24 * 3600)).toBe(1n);
    expect(await keys()).toEqual(["two-days-old"]);
  });

  it("deletes at most 1000 rows per batch and finishes remaining work on later runs", async () => {
    await db
      .insertInto("idempotency_keys")
      .values(Array.from({ length: 1005 }, (_, index) => row(`expired-${index}`)))
      .execute();
    expect(await prune(1_000)).toBe(1_000n);
    expect(await keys()).toHaveLength(5);
    expect(await prune(1_000)).toBe(5n);
    expect(await prune(1_000)).toBe(0n);
  });

  it("deletes oldest rows first and breaks equal-age ties by ID", async () => {
    const sameTime = new Date(Date.now() - 2 * DAY_MS);
    await db
      .insertInto("idempotency_keys")
      .values(row("tie-first", { created_at: sameTime }))
      .execute();
    await db
      .insertInto("idempotency_keys")
      .values(row("tie-second", { created_at: sameTime }))
      .execute();
    await db
      .insertInto("idempotency_keys")
      .values(
        row("oldest", {
          created_at: new Date(Date.now() - 3 * DAY_MS),
        }),
      )
      .execute();
    expect(await prune(2)).toBe(2n);
    expect(await keys()).toEqual(["tie-second"]);
  });

  it("restores deletions when the surrounding transaction rolls back", async () => {
    await db.insertInto("idempotency_keys").values(row("rollback")).execute();
    const error = new Error("Cancel cleanup before commit");
    await expect(
      db.transaction().execute(async (trx) => {
        expect(await pruneIdempotencyKeys(trx, { limit: 1_000 })).toBe(1n);
        expect(await trx.selectFrom("idempotency_keys").select("key").execute()).toEqual([]);
        throw error;
      }),
    ).rejects.toBe(error);
    expect(await keys()).toEqual(["rollback"]);
    expect(await prune()).toBe(1n);
  });

  it("allows concurrent cleanup without waiting on rows held by another pruning transaction", async () => {
    await db
      .insertInto("idempotency_keys")
      .values([row("oldest", { created_at: new Date(Date.now() - 3 * DAY_MS) }), row("next")])
      .execute();
    const transactions: ControlledTransaction<Database>[] = [];
    try {
      const first = await db.startTransaction().execute();
      transactions.push(first);
      const second = await db.startTransaction().execute();
      transactions.push(second);
      await sql.raw("SET LOCAL lock_timeout = '500ms'").execute(second);
      await sql.raw("SET LOCAL statement_timeout = '2s'").execute(second);
      expect(await pruneIdempotencyKeys(first, { limit: 1 })).toBe(1n);
      expect(await pruneIdempotencyKeys(second, { limit: 1 })).toBe(1n);
      await second.commit().execute();
      await first.rollback().execute();
    } finally {
      for (const trx of transactions) {
        if (!trx.isCommitted && !trx.isRolledBack) await trx.rollback().execute();
      }
    }
    expect(await keys()).toEqual(["oldest"]);
    expect(await prune(1)).toBe(1n);
    expect(await keys()).toEqual([]);
  });
});
