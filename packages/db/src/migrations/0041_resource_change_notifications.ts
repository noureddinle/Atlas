import { type Kysely, sql } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0041_resource_change_notifications.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER payments_notify_resource_change
      ON public.payments;

    DROP TRIGGER checkout_sessions_notify_resource_change
      ON public.checkout_sessions;

    DROP TRIGGER assistant_jobs_notify_resource_change
      ON public.assistant_jobs;

    DROP FUNCTION public.notify_resource_change();
  `.execute(db);
}
