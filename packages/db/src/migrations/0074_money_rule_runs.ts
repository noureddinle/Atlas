import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0074_money_rule_runs.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0074_money_rule_runs.down.sql"]);
}
