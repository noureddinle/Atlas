import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0059_earmark_pot_conversion/01_schema.sql",
    "0059_earmark_pot_conversion/02_source_guards.sql",
    "0059_earmark_pot_conversion/03_completion_guards.sql",
  ]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error(
    "Earmark-to-pot conversion migration is forward-only. Use a new migration to change it.",
  );
}
