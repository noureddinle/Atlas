import { randomUUID } from "node:crypto";
import { createDatabase, type DatabaseClient } from "@atlas/db";
import { sql } from "kysely";
import { Migrator } from "kysely/migration";
import { migrationProvider } from "../../../../packages/db/src/migrations/provider.js";

/** The supplied connection needs CREATEDB. Only this fixture's unique child database is changed. */
export function createIsolatedPostgres(
  adminDatabaseUrl: string,
  prefix: string,
): {
  db: DatabaseClient;
  databaseUrl: string;
  start(): Promise<void>;
  close(): Promise<void>;
} {
  if (!/^[a-z][a-z0-9_]{0,20}$/.test(prefix)) throw new RangeError("Invalid test database prefix");
  const databaseName = `${prefix}_${randomUUID().replaceAll("-", "")}`;
  const adminUrl = new URL(adminDatabaseUrl);
  const databaseUrl = new URL(adminUrl);
  databaseUrl.pathname = `/${databaseName}`;
  const admin = createDatabase({ DATABASE_URL: adminUrl.href });
  const db = createDatabase({ DATABASE_URL: databaseUrl.href });
  let created = false;
  let closing: Promise<void> | undefined;

  return {
    db,
    databaseUrl: databaseUrl.href,

    async start() {
      await sql`CREATE DATABASE ${sql.id(databaseName)} WITH TEMPLATE template0`.execute(admin);
      created = true;
      const { error } = await new Migrator({ db, provider: migrationProvider }).migrateToLatest();
      if (error) throw error;
    },

    close() {
      closing ??= (async () => {
        const errors: unknown[] = [];
        for (const dispose of [
          () => db.destroy(),
          async () => {
            if (created) {
              // Avoid terminating pool connections that are still closing after destroy().
              await sql`DROP DATABASE ${sql.id(databaseName)}`.execute(admin);
              created = false;
            }
          },
          () => admin.destroy(),
        ]) {
          try {
            await dispose();
          } catch (error) {
            errors.push(error);
          }
        }
        if (errors.length)
          throw new AggregateError(errors, "Could not clean up isolated PostgreSQL fixtures");
      })();
      return closing;
    },
  };
}
