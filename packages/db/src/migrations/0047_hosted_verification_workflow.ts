import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";
export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0047_hosted_verification_workflow.sql"]);
}
