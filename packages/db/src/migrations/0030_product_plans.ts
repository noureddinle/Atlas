import type { Kysely } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0030_product_plans/01_plans.sql",
    "0030_product_plans/02_price_terms.sql",
  ]);
}
