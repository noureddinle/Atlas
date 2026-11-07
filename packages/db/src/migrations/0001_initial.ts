import { readFile } from "node:fs/promises";
import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>): Promise<void> {
  const source = await readFile(new URL("../../sql/0001_initial.sql", import.meta.url), "utf8");
  await sql.raw(source).execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
  // Explicit objects only. RESTRICT refuses rollback if later, unmanaged objects depend on them.
  // Kysely's own migration bookkeeping and pg-boss's separate schema are preserved.
  await sql
    .raw(`
    DROP TABLE audit_logs, settlement_lines, settlements, webhook_deliveries,
      webhook_endpoints, events, acquirer_callbacks, idempotency_keys, refunds,
      checkout_line_items, checkout_sessions, payment_events, payments, payment_links,
      merchant_acquirer_accounts, acquirers, api_keys, bank_accounts,
      onboarding_decisions, kyc_documents, merchant_members, merchants, users RESTRICT;
    DROP TYPE checkout_status, member_role, delivery_status, refund_status,
      payment_status, env_mode, document_status, document_type, merchant_status, merchant_type RESTRICT;
  `)
    .execute(db);
  // Extensions may predate this migration or be shared: leave pgcrypto and citext installed.
}
