import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

const migrationFiles = [
  "01_refund_schema.sql",
  "02_refund_transitions.sql",
  "03_refund_accounting.sql",
  "04_payment_transitions.sql",
  "05_payment_history.sql",
  "06_payment_capture.sql",
  "07_settlement_posting.sql",
] as const;

export async function up(db: Kysely<unknown>): Promise<void> {
  const sources = await Promise.all(
    migrationFiles.map((file) =>
      readFile(new URL(`../../sql/0028_refund_lifecycle/${file}`, import.meta.url), "utf8"),
    ),
  );

  // Assemble the complete migration before executing it in the migrator's transaction.
  await sql.raw(sources.join("\n\n")).execute(db);
}
