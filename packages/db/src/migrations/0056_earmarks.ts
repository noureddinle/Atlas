import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0056_earmarks/01_schema.sql",
    "0056_earmarks/01_guards.sql",
    "0056_earmarks/03_history.sql",
  ]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error(
    "Earmarks migration is forward-only. Use a new migration to change it.",
  );
}