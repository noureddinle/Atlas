import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { recipientVerificationColumns } from "./columns.js";
import { RecipientVerificationConflictError } from "./errors.js";
import { lockRecipientVerificationById } from "./queries.js";
import type {
  RecipientVerificationSubmissionResult,
  RecordRecipientVerificationSubmissionInput,
} from "./types.js";
import { assertRecipientVerificationReference } from "./validation.js";

// Trusted gateway responses or recovery results only.
// Propagate errors so the caller rolls back the transaction.
export async function recordRecipientVerificationSubmission(
  trx: Transaction<Database>,
  input: RecordRecipientVerificationSubmissionInput,
): Promise<RecipientVerificationSubmissionResult | undefined> {
  assertRecipientVerificationReference(input.provider_reference);

  const existing = await lockRecipientVerificationById(trx, input);

  if (!existing || existing.provider_account_id === null || existing.dispatch_started_at === null) {
    return undefined;
  }

  if (existing.provider_reference !== null) {
    if (existing.provider_reference !== input.provider_reference) {
      throw new RecipientVerificationConflictError();
    }

    return { verification: existing, replayed: true };
  }

  if (existing.status !== "pending") return undefined;

  try {
    const verification = await trx
      .updateTable("recipient_verifications")
      .set({
        provider_reference: input.provider_reference,
        updated_at: sql<Date>`statement_timestamp()`,
      })
      .where("id", "=", existing.id)
      .where("merchant_id", "=", input.merchant_id)
      .where("recipient_id", "=", input.recipient_id)
      .where("payment_provider_id", "=", input.payment_provider_id)
      .where("provider_account_id", "=", existing.provider_account_id)
      .where("dispatch_started_at", "is not", null)
      .where("provider_reference", "is", null)
      .where("status", "=", "pending")
      .returning(recipientVerificationColumns)
      .executeTakeFirstOrThrow();

    return { verification, replayed: false };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505" &&
      "constraint" in error &&
      error.constraint === "recipient_verifications_provider_reference_key"
    ) {
      throw new RecipientVerificationConflictError();
    }

    throw error;
  }
}
