import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

const migrationFiles = [
  "01_products.sql",
  "02_product_prices.sql",
  "03_catalog_guards.sql",
] as const;

export async function up(db: Kysely<unknown>): Promise<void> {
  const sources = await Promise.all(
    migrationFiles.map((file) =>
      readFile(new URL(`../../sql/0029_products_and_prices/${file}`, import.meta.url), "utf8"),
    ),
  );

  await sql.raw(sources.join("\n\n")).execute(db);
}
