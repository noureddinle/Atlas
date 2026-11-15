import { type Kysely, sql } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0042_payout_resource_notifications.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`DROP TRIGGER payouts_notify_resource_change ON public.payouts`.execute(db);
}
