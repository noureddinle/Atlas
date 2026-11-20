import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0027_merchant_checkout_origins.sql", import.meta.url),
    "utf8",
  );

  await sql.raw(source).execute(db);
}
