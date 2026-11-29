import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockRecipientById } from "../../recipients/queries.js";
import { recipientVerificationColumns } from "./columns.js";
import { RecipientVerificationConflictError } from "./errors.js";
import {
  findRecipientVerificationByProviderReference,
  lockRecipientVerificationById,
} from "./queries.js";
import type {
  ApplyRecipientVerificationResultInput,
  CreateRecipientVerificationInput,
  RecipientVerification,
} from "./types.js";
import { assertRecipientVerificationReference } from "./validation.js";

export async function createRecipientVerification(
  trx: Transaction<Database>,
  input: CreateRecipientVerificationInput,
): Promise<RecipientVerification | undefined> {
  assertRecipientVerificationReference(input.provider_reference);
  const recipient = await lockRecipientById(trx, {
    merchant_id: input.merchant_id,
    recipient_id: input.recipient_id,
  });
  if (!recipient || recipient.disabled_at !== null) return undefined;
  const created = await trx
    .insertInto("recipient_verifications")
    .values({
      merchant_id: input.merchant_id,
      recipient_id: input.recipient_id,
      payment_provider_id: input.payment_provider_id,
      method: input.method,
      provider_reference: input.provider_reference,
      status: "pending",
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .onConflict((conflict) =>
      conflict.columns(["payment_provider_id", "provider_reference"]).doNothing(),
    )
    .returning(recipientVerificationColumns)
    .executeTakeFirst();
  if (created) return created;

  const existing = await findRecipientVerificationByProviderReference(trx, input);
  if (
    !existing ||
    existing.merchant_id !== input.merchant_id ||
    existing.recipient_id !== input.recipient_id ||
    existing.method !== input.method
  ) {
    throw new RecipientVerificationConflictError();
  }
  return existing;
}

// Authenticated, normalized payment provider results only. Disabled-recipient callbacks
// may complete history, but eligibility always requires an active recipient.
export async function applyRecipientVerificationResult(
  trx: Transaction<Database>,
  input: ApplyRecipientVerificationResultInput,
): Promise<RecipientVerification | undefined> {
  assertRecipientVerificationReference(input.provider_reference);
  if (input.status !== "verified" && input.status !== "rejected" && input.status !== "expired") {
    throw new RangeError("Payment provider bank result must be verified, rejected or expired");
  }
  const existing = await lockRecipientVerificationById(trx, input);
  if (!existing || existing.provider_reference !== input.provider_reference) return undefined;
  if (existing.status === input.status) return existing;
  if (existing.status !== input.expected_status) return undefined;
  if (
    existing.status !== "pending" &&
    !(existing.status === "verified" && input.status === "expired")
  ) {
    return undefined;
  }
  return trx
    .updateTable("recipient_verifications")
    .set({ status: input.status, updated_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", input.verification_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("recipient_id", "=", input.recipient_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("provider_reference", "=", input.provider_reference)
    .where("status", "=", input.expected_status)
    .returning(recipientVerificationColumns)
    .executeTakeFirst();
}
