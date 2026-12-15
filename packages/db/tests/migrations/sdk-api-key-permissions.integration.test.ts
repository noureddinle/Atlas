import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/client/index.js";
import { migrationProvider } from "../../src/migrations/provider.js";
import { createApiKey, revokeApiKey } from "../../src/repositories/api-keys/commands.js";
import { findActiveApiKeyByHash, findApiKeyById } from "../../src/repositories/api-keys/queries.js";
import type { ApiKey, ApiKeyPermission } from "../../src/repositories/api-keys/types.js";

const adminUrl = process.env.DB_TEST_ADMIN_DATABASE_URL;

function useMigrationDatabase() {
  const name = `sdk_permissions_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(adminUrl ?? "postgresql://synthetic@127.0.0.1:1/postgres");
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  const db = createDatabase({ DATABASE_URL: url.href });
  const migrator = new Migrator({ db, provider: migrationProvider });
  let created = false;

  beforeAll(async () => {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}" WITH TEMPLATE template0`);
    created = true;
  }, 30_000);

  afterAll(async () => {
    await db.destroy();
    try {
      if (created) await admin.query(`DROP DATABASE "${name}"`);
    } finally {
      await admin.end();
    }
  });

  return { db, migrator };
}

describe.skipIf(!adminUrl)("0052_sdk_api_key_permissions", () => {
  const { migrator } = useMigrationDatabase();
  const target = "0052_sdk_api_key_permissions";

  beforeAll(async () => {
    const applied = await migrator.migrateTo(target);
    if (applied.error) throw applied.error;
  }, 30_000);

  it("refuses rollback without removing the recorded migration", async () => {
    const rollback = await migrator.migrateDown();
    expect(rollback.results).toEqual([
      { migrationName: target, direction: "Down", status: "Error" },
    ]);
    expect(rollback.error).toMatchObject({
      message: expect.stringContaining("SDK API-key permissions are forward-only"),
    });
    const recorded = (await migrator.getMigrations()).find((item) => item.name === target);
    expect(recorded?.executedAt).toBeDefined();
  });

  it("does not reapply an already recorded permission migration", async () => {
    const replay = await migrator.migrateTo(target);
    if (replay.error) throw replay.error;
    expect(replay.results).toEqual([]);
  });
});

describe.skipIf(!adminUrl)("SDK API-key permissions migration PostgreSQL", () => {
  const { db, migrator } = useMigrationDatabase();
  const merchantId = randomUUID();
  let previous: ApiKey | undefined;
  const legacyHash = randomBytes(32).toString("hex");

  beforeAll(async () => {
    const before = await migrator.migrateTo("0051_chat_runs_naming");
    if (before.error) throw before.error;
    await sql`
      INSERT INTO public.merchants (id, type, status, legal_name, display_name, ae_number)
      VALUES (${merchantId}, 'auto_entrepreneur', 'approved', 'SDK fixture', 'SDK fixture', ${`AE-${merchantId}`})
    `.execute(db);
    // Seed the schema before the permission migration directly. Current
    // repositories target the final schema without the removed mode column.
    const seeded = await sql<ApiKey>`
      INSERT INTO public.api_keys
        (merchant_id, mode, key_hash, prefix, label, permissions, expires_at)
      VALUES
        (${merchantId}, 'live', ${legacyHash}, 'sk_fixture123456', 'Existing key',
         '{"payments:read"}', statement_timestamp() + interval '1 hour')
      RETURNING id, merchant_id, prefix, label, permissions::text[] AS permissions, expires_at,
        revoked_at, last_used_at, created_at
    `.execute(db);
    previous = seeded.rows[0];
    expect(previous).toBeDefined();
    const after = await migrator.migrateToLatest();
    if (after.error) throw after.error;
  }, 30_000);

  it("preserves existing key identity, grants, expiry and revocation metadata", async () => {
    if (!previous) throw new Error("Missing legacy key fixture");
    expect(await findApiKeyById(db, { merchant_id: merchantId, api_key_id: previous.id })).toEqual(
      previous,
    );
  });

  const permissions = [
    "customers",
    "products",
    "prices",
    "plans",
    "invoices",
    "subscriptions",
    "tax_rates",
  ].flatMap((resource) => [`${resource}:read`, `${resource}:write`] as ApiKeyPermission[]);
  it.each(permissions)(
    "persists and authenticates %s while rejecting its opposite grant",
    async (permission) => {
      const hash = randomBytes(32).toString("hex");
      const record = await db.transaction().execute((trx) =>
        createApiKey(trx, {
          merchant_id: merchantId,
          key_hash: hash,
          prefix: `sk_${randomBytes(7).toString("hex").slice(0, 13)}`,
          label: "New scoped key",
          permissions: [permission],
          ttl_seconds: 3600,
        }),
      );
      expect(record?.permissions).toEqual([permission]);
      const lookup = { key_hash: hash, required_permission: permission };
      expect(await findActiveApiKeyByHash(db, lookup)).toMatchObject({
        id: record?.id,
        permissions: [permission],
      });
      const opposite = permission.replace(
        /:(read|write)$/,
        permission.endsWith(":read") ? ":write" : ":read",
      ) as ApiKeyPermission;
      expect(
        await findActiveApiKeyByHash(db, { ...lookup, required_permission: opposite }),
      ).toBeUndefined();
    },
  );

  it("enforces revocation for the newly added permissions", async () => {
    const hash = randomBytes(32).toString("hex");
    const record = await db.transaction().execute((trx) =>
      createApiKey(trx, {
        merchant_id: merchantId,
        key_hash: hash,
        prefix: "sk_revoked123456",
        label: "Revocation fixture",
        permissions: ["invoices:read"],
        ttl_seconds: 3600,
      }),
    );
    if (!record) throw new Error("Missing key fixture");
    await db
      .transaction()
      .execute((trx) => revokeApiKey(trx, { merchant_id: merchantId, api_key_id: record.id }));
    expect(
      await findActiveApiKeyByHash(db, {
        key_hash: hash,
        required_permission: "invoices:read",
      }),
    ).toBeUndefined();
  });
});
