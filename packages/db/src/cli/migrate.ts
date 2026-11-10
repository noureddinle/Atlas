import { getDatabaseConfig } from "@software/config";
import { Migrator } from "kysely/migration";
import { createDatabase } from "../client/index.js";
import { migrationProvider } from "../migrations/provider.js";

const direction = process.argv[2];
if (direction !== "up" && direction !== "down") throw new Error("Usage: migrate.js up|down");
const db = createDatabase(getDatabaseConfig());
try {
  const migrator = new Migrator({
    db,
    provider: migrationProvider,
  });
  const { error, results } =
    direction === "up" ? await migrator.migrateToLatest() : await migrator.migrateDown();
  for (const result of results ?? [])
    console.log(`${result.migrationName}: ${result.direction} ${result.status}`);
  if (error) {
    // Do not dump database errors, which can include connection strings or row contents.
    console.error("Migration failed. Check schema prerequisites and database connectivity.");
    process.exitCode = 1;
  }
} finally {
  await db.destroy();
}
