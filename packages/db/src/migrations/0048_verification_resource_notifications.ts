import { type Kysely, sql } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0048_verification_resource_notifications.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER verification_cases_notify_resource_change
    ON public.verification_cases
  `.execute(db);

  await sql`
    DROP FUNCTION public.notify_verification_case_change()
  `.execute(db);
}
