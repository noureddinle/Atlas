import { type Kysely, sql } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, ["0049_invoice_resource_notifications.sql"]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER invoice_payments_notify_resource_change
    ON public.invoice_payments
  `.execute(db);

  await sql`
    DROP TRIGGER invoices_notify_resource_change
    ON public.invoices
  `.execute(db);

  await sql`
    DROP FUNCTION public.notify_invoice_payment_change()
  `.execute(db);
}
