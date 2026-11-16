import { randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";

// Opt-in: requires CREATEDB. Only this fixture's unique child database is changed.
const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

describe.skipIf(!adminUrl)("resource notification migration PostgreSQL", () => {
  const name = `resource_change_migration_${randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const db = createDatabase({ DATABASE_URL: url.href });
  const migrator = new Migrator({ db, provider: migrationProvider });
  const notificationMigrations = [
    "0041_resource_change_notifications",
    "0042_payout_resource_notifications",
    "0043_refund_resource_notifications",
  ];
  const migrationName = "0043_refund_resource_notifications";
  let created = false;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
  });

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

  async function triggers() {
    const result = await sql<{ name: string; oid: number }>`
      SELECT trigger.tgname AS name, trigger.oid::integer AS oid
      FROM pg_catalog.pg_trigger AS trigger
      JOIN pg_catalog.pg_class AS relation ON relation.oid = trigger.tgrelid
      JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'public'
        AND relation.relname IN ('payments', 'checkout_sessions', 'assistant_jobs', 'payouts', 'refunds', 'verification_cases', 'invoices', 'invoice_payments', 'subscriptions')
        AND NOT trigger.tgisinternal
      ORDER BY trigger.tgname
    `.execute(db);
    return result.rows;
  }

  async function notificationFunctionExists() {
    const result = await sql<{ present: boolean }>`
      SELECT pg_catalog.to_regprocedure('public.notify_resource_change()') IS NOT NULL AS present
    `.execute(db);
    return result.rows[0]?.present;
  }

  it("applies every migration from empty, rolls back only wakeups, and reapplies them", async () => {
    const applied = await migrator.migrateTo(migrationName);
    expect(applied.error).toBeUndefined();
    expect(applied.results?.at(-1)).toMatchObject({
      migrationName,
      direction: "Up",
      status: "Success",
    });
    expect(
      (await migrator.getMigrations())
        .filter((migration) => migration.name <= migrationName)
        .every((migration) => migration.executedAt),
    ).toBe(true);
    expect(await notificationFunctionExists()).toBe(true);

    const before = await triggers();
    const isNotification = (trigger: { name: string }) =>
      trigger.name.endsWith("_notify_resource_change");
    expect(before.filter(isNotification).map((trigger) => trigger.name)).toEqual([
      "assistant_jobs_notify_resource_change",
      "checkout_sessions_notify_resource_change",
      "payments_notify_resource_change",
      "payouts_notify_resource_change",
      "refunds_notify_resource_change",
    ]);
    const guards = before.filter((trigger) => !isNotification(trigger));
    expect(guards.length).toBeGreaterThan(0);

    const expectedAfterRollback = [
      [
        "assistant_jobs_notify_resource_change",
        "checkout_sessions_notify_resource_change",
        "payments_notify_resource_change",
        "payouts_notify_resource_change",
      ],
      [
        "assistant_jobs_notify_resource_change",
        "checkout_sessions_notify_resource_change",
        "payments_notify_resource_change",
      ],
      [],
    ];
    for (const [index, migrationName] of [...notificationMigrations].reverse().entries()) {
      const rolledBack = await migrator.migrateDown();
      expect(rolledBack.error).toBeUndefined();
      expect(rolledBack.results).toEqual([{ migrationName, direction: "Down", status: "Success" }]);
      expect(await notificationFunctionExists()).toBe(index < 2);
      const current = await triggers();
      expect(current.filter(isNotification).map((trigger) => trigger.name)).toEqual(
        expectedAfterRollback[index],
      );
      expect(current.filter((trigger) => !isNotification(trigger))).toEqual(guards);
    }

    const reapplied = await migrator.migrateTo(migrationName);
    expect(reapplied.error).toBeUndefined();
    expect(reapplied.results).toEqual(
      notificationMigrations.map((migrationName) => ({
        migrationName,
        direction: "Up",
        status: "Success",
      })),
    );
    expect(await notificationFunctionExists()).toBe(true);
    const after = await triggers();
    expect(after.filter((trigger) => !isNotification(trigger))).toEqual(guards);
    expect(after.filter(isNotification).map((trigger) => trigger.name)).toEqual(
      before.filter(isNotification).map((trigger) => trigger.name),
    );
    const repeated = await migrator.migrateTo(migrationName);
    expect(repeated.error).toBeUndefined();
    expect(repeated.results).toEqual([]);
  }, 30_000);

  it("rolls back and reapplies verification wakeups without changing lifecycle guards", async () => {
    const migrationName = "0048_verification_resource_notifications";
    expect((await migrator.migrateTo(migrationName)).error).toBeUndefined();
    const before = await triggers();
    const name = "verification_cases_notify_resource_change";
    expect(before.some((trigger) => trigger.name === name)).toBe(true);
    const existing = before.filter((trigger) => trigger.name !== name);
    const rolledBack = await migrator.migrateDown();
    expect(rolledBack.error).toBeUndefined();
    expect(rolledBack.results).toEqual([{ migrationName, direction: "Down", status: "Success" }]);
    expect(await triggers()).toEqual(existing);
    expect(
      (
        await sql<{
          present: boolean;
        }>`SELECT pg_catalog.to_regprocedure('public.notify_verification_case_change()') IS NOT NULL AS present`.execute(
          db,
        )
      ).rows[0]?.present,
    ).toBe(false);
    expect(await notificationFunctionExists()).toBe(true);
    const reapplied = await migrator.migrateTo(migrationName);
    expect(reapplied.error).toBeUndefined();
    expect(reapplied.results).toEqual([{ migrationName, direction: "Up", status: "Success" }]);
    expect((await triggers()).filter((trigger) => trigger.name !== name)).toEqual(existing);
    expect((await migrator.migrateTo(migrationName)).results).toEqual([]);
  }, 30_000);
  it("rolls back and reapplies invoice wakeups without removing billing guards", async () => {
    const migrationName = "0049_invoice_resource_notifications";
    expect((await migrator.migrateTo(migrationName)).error).toBeUndefined();
    const names = new Set([
      "invoices_notify_resource_change",
      "invoice_payments_notify_resource_change",
    ]);
    const before = await triggers();
    expect(before.filter((trigger) => names.has(trigger.name))).toHaveLength(2);
    const guards = before.filter((trigger) => !names.has(trigger.name));
    const rollback = await migrator.migrateDown();
    expect(rollback.error).toBeUndefined();
    expect(rollback.results).toEqual([{ migrationName, direction: "Down", status: "Success" }]);
    expect(await triggers()).toEqual(guards);
    expect(
      (
        await sql<{
          present: boolean;
        }>`SELECT pg_catalog.to_regprocedure('public.notify_invoice_payment_change()') IS NOT NULL AS present`.execute(
          db,
        )
      ).rows[0]?.present,
    ).toBe(false);
    expect(await notificationFunctionExists()).toBe(true);
    const reapplied = await migrator.migrateTo(migrationName);
    expect(reapplied.error).toBeUndefined();
    expect(reapplied.results).toEqual([{ migrationName, direction: "Up", status: "Success" }]);
    expect((await triggers()).filter((trigger) => !names.has(trigger.name))).toEqual(guards);
    expect((await migrator.migrateTo(migrationName)).results).toEqual([]);
  }, 30_000);
  it("rolls back and reapplies subscription wakeups without changing billing guards", async () => {
    const migrationName = "0050_subscription_resource_notifications";
    expect((await migrator.migrateTo(migrationName)).error).toBeUndefined();
    const before = await triggers();
    const name = "subscriptions_notify_resource_change";
    expect(before.some((trigger) => trigger.name === name)).toBe(true);
    const guards = before.filter((trigger) => trigger.name !== name);
    const rollback = await migrator.migrateDown();
    expect(rollback.error).toBeUndefined();
    expect(rollback.results).toEqual([{ migrationName, direction: "Down", status: "Success" }]);
    expect(await triggers()).toEqual(guards);
    expect(await notificationFunctionExists()).toBe(true);
    const reapplied = await migrator.migrateTo(migrationName);
    expect(reapplied.error).toBeUndefined();
    expect(reapplied.results).toEqual([{ migrationName, direction: "Up", status: "Success" }]);
    expect((await triggers()).filter((trigger) => trigger.name !== name)).toEqual(guards);
    expect((await migrator.migrateTo(migrationName)).results).toEqual([]);
  }, 30_000);
});
