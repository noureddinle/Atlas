import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(
      await readFile(
        new URL("../../sql/0019_public_checkout_event_names.sql", import.meta.url),
        "utf8",
      ),
    )
    .execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    UPDATE public.events
    SET type = replace(type, 'checkout.', 'checkout_session.')
    WHERE type IN ('checkout.completed', 'checkout.expired', 'checkout.canceled');

    UPDATE public.webhook_endpoints
    SET event_types = ARRAY(
      SELECT DISTINCT CASE
        WHEN type IN ('checkout.completed', 'checkout.expired', 'checkout.canceled')
          THEN replace(type, 'checkout.', 'checkout_session.')
        ELSE type
      END
      FROM unnest(event_types) AS type
      ORDER BY 1
    )
    WHERE event_types && ARRAY['checkout.completed', 'checkout.expired', 'checkout.canceled'];
  `)
    .execute(db);
}
