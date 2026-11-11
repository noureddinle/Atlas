import { randomUUID } from "node:crypto";
import { sql, type Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { paymentProviderCallbackColumns } from "./columns.js";
import { PaymentProviderCallbackError } from "./errors.js";
import type {
  RecordPaymentProviderCallbackInput,
  RecordPaymentProviderCallbackResult,
} from "./types.js";
import { prepareCallbackRecord, REJECTED_DEDUPE_PREFIX } from "./validation.js";

const now = sql<Date>`statement_timestamp()`;

export async function recordPaymentProviderCallback(
  trx: Transaction<Database>,
  input: RecordPaymentProviderCallbackInput,
): Promise<RecordPaymentProviderCallbackResult> {
  const prepared = prepareCallbackRecord(input);
  const { verification } = prepared;

  const metadata = {
    payment_provider_id: prepared.payment_provider_id,
    body_sha256: prepared.body_sha256,
    body_bytes: prepared.body_bytes,
    received_at: now,
  };

  if (verification.kind !== "verified") {
    const callback = await trx
      .insertInto("payment_provider_callbacks")
      .values({
        ...metadata,
        dedupe_key: `${REJECTED_DEDUPE_PREFIX}${randomUUID()}`,
        normalized_payload: null,
        signature_valid:
          verification.kind === "invalid_signature" ? false : verification.signatureValid,
        processed_at: now,
        process_error: verification.kind,
      })
      .returning(paymentProviderCallbackColumns)
      .executeTakeFirstOrThrow();

    return {
      callback,
      duplicate: false,
      payload_matches: false,
    };
  }

  const payload = verification.callback;

  const payment = await trx
    .selectFrom("payments")
    .select("id")
    .where("id", "=", prepared.payment_id)
    .where("payment_provider_id", "=", prepared.payment_provider_id)
    .where("order_ref", "=", payload.orderRef)
    .executeTakeFirst();

  if (!payment) {
    throw new PaymentProviderCallbackError("payment_mismatch");
  }

  const inserted = await trx
    .insertInto("payment_provider_callbacks")
    .values({
      ...metadata,
      payment_id: payment.id,
      dedupe_key: payload.dedupeKey,
      normalized_payload: payload,
      signature_valid: true,
    })
    .onConflict((conflict) => conflict.columns(["payment_provider_id", "dedupe_key"]).doNothing())
    .returning(paymentProviderCallbackColumns)
    .executeTakeFirst();

  if (inserted) {
    return {
      callback: inserted,
      duplicate: false,
      payload_matches: true,
    };
  }

  const existing = await trx
    .selectFrom("payment_provider_callbacks")
    .select(paymentProviderCallbackColumns)
    .select(
      sql<boolean>`
        COALESCE(
          normalized_payload = ${JSON.stringify(payload)}::jsonb
          AND payment_id = ${prepared.payment_id}::uuid,
          false
        )
      `.as("payload_matches"),
    )
    .where("payment_provider_id", "=", prepared.payment_provider_id)
    .where("dedupe_key", "=", payload.dedupeKey)
    .executeTakeFirstOrThrow();

  const { payload_matches, ...callback } = existing;

  return {
    callback,
    duplicate: true,
    payload_matches,
  };
}
