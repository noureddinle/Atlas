import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { getDatabaseConfig } from "@atlas/config";
import { Migrator } from "kysely/migration";
import { Client } from "pg";
import { createDatabase } from "../client/index.js";
import { migrationProvider } from "../migrations/provider.js";

const argument = process.argv[2];
if (process.argv.length > 3 || (argument !== undefined && argument !== "--check")) {
  throw new Error("Usage: schema-snapshot.js [--check]");
}

const executeFile = promisify(execFile);
const adminUrl = new URL(
  process.env.DB_TEST_ADMIN_DATABASE_URL ?? getDatabaseConfig().DATABASE_URL,
);
const databaseName = `atlas_schema_${randomUUID().replaceAll("-", "")}`;
const databaseUrl = new URL(adminUrl);
databaseUrl.pathname = `/${databaseName}`;

const admin = new Client({
  connectionString: adminUrl.href,
  connectionTimeoutMillis: 5000,
});
const db = createDatabase({ DATABASE_URL: databaseUrl.href });
const snapshotPath = fileURLToPath(new URL("../../schema.sql", import.meta.url));
let created = false;

try {
  const { stdout: version } = await executeFile("pg_dump", ["--version"]);
  if (!/\(PostgreSQL\) 16\./.test(version)) {
    throw new Error("PostgreSQL 16 pg_dump is required.");
  }

  await admin.connect();
  await admin.query(`CREATE DATABASE "${databaseName}" WITH TEMPLATE template0`);
  created = true;

  const migration = await new Migrator({
    db,
    provider: migrationProvider,
  }).migrateToLatest();

  if (migration.error) throw migration.error;

  // Keep credentials out of the child process command line.
  const dumpUrl = new URL(databaseUrl);
  const environment = { ...process.env };
  if (dumpUrl.password) {
    environment.PGPASSWORD = decodeURIComponent(dumpUrl.password);
  }
  dumpUrl.password = "";

  const { stdout } = await executeFile(
    "pg_dump",
    [
      "--dbname",
      dumpUrl.href,
      "--schema-only",
      "--schema=public",
      "--no-owner",
      "--no-privileges",
      "--exclude-table=public.kysely_migration",
      "--exclude-table=public.kysely_migration_lock",
      "--restrict-key=AtlasSchemaSnapshot",
    ],
    { env: environment, maxBuffer: 16 * 1024 * 1024 },
  );

  // Patch-version comments do not represent schema changes.
  const snapshot = stdout.replace(/^-- Dumped (?:from database|by pg_dump) version .*\r?\n/gm, "");

  if (argument === "--check") {
    const existing = await readFile(snapshotPath, "utf8").catch(() => null);

    if (existing !== snapshot) {
      console.error("schema.sql is missing or outdated. Run pnpm db:schema-snapshot.");
      process.exitCode = 1;
    } else {
      console.log("schema.sql is up to date.");
    }
  } else {
    await writeFile(snapshotPath, snapshot, "utf8");
    console.log("Wrote packages/db/schema.sql.");
  }
} catch {
  console.error(
    "Schema snapshot failed. Check migrations, database-creation permissions and PostgreSQL 16 pg_dump.",
  );
  process.exitCode = 1;
} finally {
  try {
    await db.destroy();
  } finally {
    try {
      if (created) {
        await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
      }
    } finally {
      await admin.end();
    }
  }
}
