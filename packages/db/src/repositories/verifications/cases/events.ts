import { sql } from "kysely";
import type { DatabaseClient, DatabaseTransaction } from "../../../client/types.js";
import type { VerificationCase } from "./types.js";

export async function findVerificationWebhookEvent(
  db: DatabaseClient,
  input: { event_id: string; verification_id: string; merchant_id: string },
) {
  return db
    .selectFrom("verification_webhook_events")
    .select(["id", "processed_at"])
    .where("id", "=", input.event_id)
    .where("verification_id", "=", input.verification_id)
    .where("merchant_id", "=", input.merchant_id)
    .executeTakeFirst();
}

export async function insertVerificationWebhookEvent(
  trx: DatabaseTransaction,
  input: { verification: VerificationCase; event_id: string; payload_hash: string },
) {
  const c = input.verification;
  const inserted = await trx
    .insertInto("verification_webhook_events")
    .values({
      verification_id: c.id,
      merchant_id: c.merchant_id,
      kind: c.kind,
      provider_code: c.provider_code,
      provider_environment: c.provider_environment,
      event_id: input.event_id,
      payload_hash: input.payload_hash,
    })
    .onConflict((oc) =>
      oc.columns(["provider_code", "provider_environment", "event_id"]).doNothing(),
    )
    .returning("id")
    .executeTakeFirst();
  if (inserted) return inserted;
  const previous = await trx
    .selectFrom("verification_webhook_events")
    .select(["verification_id", "payload_hash"])
    .where("provider_code", "=", c.provider_code)
    .where("provider_environment", "=", c.provider_environment)
    .where("event_id", "=", input.event_id)
    .executeTakeFirst();
  if (
    !previous ||
    previous.verification_id !== c.id ||
    previous.payload_hash !== input.payload_hash
  ) {
    throw new Error("Verification webhook delivery reference conflict");
  }
  return undefined;
}

export async function acknowledgeVerificationWebhook(
  trx: DatabaseTransaction,
  input: { event_id: string; merchant_id: string; verification_id: string },
) {
  const row = await trx
    .updateTable("verification_webhook_events")
    .set({ processed_at: sql<Date>`coalesce(processed_at, statement_timestamp())` })
    .where("id", "=", input.event_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("verification_id", "=", input.verification_id)
    .returning("id")
    .executeTakeFirst();
  if (!row) throw new Error("Verification webhook binding mismatch");
}

/** Trusted provider routing only; never expose this unscoped lookup to merchant requests. */
export async function findVerificationWebhookTarget(
  db: DatabaseClient,
  id: string,
  providerCode: string,
  environment: string,
) {
  return db
    .selectFrom("verification_cases")
    .select(["id", "merchant_id"])
    .where("id", "=", id)
    .where("provider_code", "=", providerCode)
    .where("provider_environment", "=", environment)
    .executeTakeFirst();
}

export async function listVerificationRecovery(db: DatabaseClient) {
  const cases = await db
    .selectFrom("verification_cases")
    .select(["id", "merchant_id", "submitted_at", "link_request_id", "link_completed_request_id"])
    .where("status", "in", ["pending", "in_review"])
    .where("created_at", ">", sql<Date>`statement_timestamp() - interval '7 days'`)
    .where("updated_at", "<", sql<Date>`statement_timestamp() - interval '2 minutes'`)
    .orderBy("updated_at")
    .limit(100)
    .execute();
  const events = await db
    .selectFrom("verification_webhook_events")
    .select(["id", "merchant_id", "verification_id"])
    .where("processed_at", "is", null)
    .orderBy("received_at")
    .limit(100)
    .execute();
  return { cases, events };
}
