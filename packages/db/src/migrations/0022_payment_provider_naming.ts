import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

async function executeMigration(db: Kysely<unknown>, file: string): Promise<void> {
  const source = await readFile(new URL(`../../sql/${file}`, import.meta.url), "utf8");
  await sql.raw(source).execute(db);
}

export async function up(db: Kysely<unknown>): Promise<void> {
  await executeMigration(db, "0022_payment_provider_naming.sql");
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await executeMigration(db, "0022_payment_provider_naming.down.sql");
}
