import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockMerchantById } from "../../merchants/queries.js";
import { verificationColumns } from "./columns.js";
import { VerificationConflictError } from "./errors.js";
import { findVerificationByProviderReference, lockMerchantVerificationById } from "./queries.js";
import type {
  ApplyIdentityVerificationResultInput,
  CreateMerchantVerificationInput,
  MerchantVerification,
} from "./types.js";
import { assertPaymentProviderVerificationResult, assertProviderReference } from "./validation.js";

// Register the opaque reference returned by the payment provider's hosted flow.
// The pending attempt carries no verified level or raw provider payload.
export async function createMerchantVerification(
  trx: Transaction<Database>,
  input: CreateMerchantVerificationInput,
): Promise<MerchantVerification | undefined> {
  assertProviderReference(input.provider_reference);
  if (!(await lockMerchantById(trx, input.merchant_id))) return undefined;

  const created = await trx
    .insertInto("merchant_verifications")
    .values({
      merchant_id: input.merchant_id,
      payment_provider_id: input.payment_provider_id,
      mode: input.mode,
      method: input.method,
      provider_reference: input.provider_reference,
      status: "pending",
      level: null,
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .onConflict((conflict) =>
      conflict.columns(["payment_provider_id", "mode", "provider_reference"]).doNothing(),
    )
    .returning(verificationColumns)
    .executeTakeFirst();

  if (created) return created;

  const existing = await findVerificationByProviderReference(trx, input);
  if (!existing || existing.merchant_id !== input.merchant_id || existing.method !== input.method) {
    throw new VerificationConflictError();
  }

  return existing;
}

// Call only with a result authenticated and normalized through gateways.
// The service owns this transaction and any permitted follow-up business writes.
// This repository never approves merchants, changes wallet tiers or posts money.
export async function applyIdentityVerificationResult(
  trx: Transaction<Database>,
  input: ApplyIdentityVerificationResultInput,
): Promise<MerchantVerification | undefined> {
  assertProviderReference(input.provider_reference);
  assertPaymentProviderVerificationResult(input);

  const existing = await lockMerchantVerificationById(trx, input);
  if (!existing || existing.provider_reference !== input.provider_reference) return undefined;

  // Exact callback replays do not modify the result or its timestamp.
  if (existing.status === input.status && existing.level === input.level) return existing;
  if (existing.status !== input.expected_status) return undefined;

  // Attempts resolve once. A verified result may subsequently expire; a new
  // level or a retry requires a new payment provider attempt rather than rewriting one.
  if (
    existing.status !== "pending" &&
    !(existing.status === "verified" && input.status === "expired")
  ) {
    return undefined;
  }

  return trx
    .updateTable("merchant_verifications")
    .set({
      status: input.status,
      level: input.level,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("id", "=", input.verification_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode)
    .where("provider_reference", "=", input.provider_reference)
    .where("status", "=", input.expected_status)
    .returning(verificationColumns)
    .executeTakeFirst();
}
