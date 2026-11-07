import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(
    new URL("../../sql/0004_authentication.sql", import.meta.url),
    "utf8",
  );
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql
    .raw(`
    DROP TABLE public.auth_tokens, public.auth_sessions RESTRICT;
    DROP TYPE public.auth_token_purpose RESTRICT;

    ALTER TABLE public.users
      DROP COLUMN email_verified_at,
      DROP COLUMN disabled_at,
      DROP COLUMN password_changed_at,
      DROP COLUMN updated_at;
  `)
    .execute(db);
}
