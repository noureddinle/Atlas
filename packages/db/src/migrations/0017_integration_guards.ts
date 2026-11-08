import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";
export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(await readFile(new URL("../../sql/0017_integration_guards.sql", import.meta.url), "utf8"))
    .execute(db);
}
export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    ALTER TABLE public.idempotency_keys DROP COLUMN lock_token;
    ALTER TABLE public.webhook_deliveries DROP COLUMN claim_token;
    DROP INDEX public.acquirer_callbacks_pending_idx;
    ALTER TABLE public.acquirer_callbacks
      DROP CONSTRAINT acquirer_callbacks_attempts_nonnegative,
      DROP COLUMN next_attempt_at,
      DROP COLUMN attempts;
    DROP INDEX public.checkout_sessions_payment_key;
  `)
    .execute(db);
}
