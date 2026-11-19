import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0052_sdk_api_key_permissions.sql"]);
}

export async function down(_db: Kysely<unknown>): Promise<void> {
  throw new Error(
    "SDK API-key permissions are forward-only. Use a new migration to change them.",
  );
}