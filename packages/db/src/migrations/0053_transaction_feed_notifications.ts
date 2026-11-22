import { type Kysely, sql } from "kysely";
import { applySqlFiles } from "./sql-files.js";

export async function up(db: Kysely<unknown>): Promise<void> {
  await applySqlFiles(db, [
    "0053_transaction_feed_notifications.sql",
  ]);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`
    DROP TRIGGER payouts_notify_transaction_feed_update
      ON public.payouts;

    DROP TRIGGER payouts_notify_transaction_feed_insert
      ON public.payouts;

    DROP TRIGGER refunds_notify_transaction_feed_update
      ON public.refunds;

    DROP TRIGGER refunds_notify_transaction_feed_insert
      ON public.refunds;

    DROP TRIGGER payments_notify_transaction_feed_update
      ON public.payments;

    DROP TRIGGER payments_notify_transaction_feed_insert
      ON public.payments;

    DROP FUNCTION public.notify_transaction_feed_change();
  `.execute(db);
}