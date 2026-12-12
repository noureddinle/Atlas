import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0078_document_embeddings.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0078_document_embeddings.down.sql"]);
}
