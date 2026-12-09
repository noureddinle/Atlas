import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0075_money_rule_activation.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0075_money_rule_activation.down.sql"]);
}
