import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(
      await readFile(
        new URL("../../sql/0018_rejected_callback_privacy.sql", import.meta.url),
        "utf8",
      ),
    )
    .execute(db);
}

export function down(): Promise<void> {
  // Data redaction is permanent. Rollback must never restore rejected payloads.
  return Promise.resolve();
}
