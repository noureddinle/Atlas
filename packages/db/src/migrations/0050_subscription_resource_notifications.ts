import { type Kysely, sql } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0050_subscription_resource_notifications.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER subscriptions_notify_resource_change
    ON public.subscriptions
  `.execute(db);
}
