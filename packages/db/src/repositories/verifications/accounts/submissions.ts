import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { accountVerificationColumns } from "./columns.js";
import { AccountVerificationConflictError } from "./errors.js";
import { lockAccountVerificationById } from "./queries.js";
import type {
  AccountVerificationSubmissionResult,
  RecordAccountVerificationSubmissionInput,
} from "./types.js";
import { assertAccountVerificationReference } from "./validation.js";

// Trusted gateway responses or recovery results only.
// Propagate errors so the caller rolls back the transaction.
export async function recordAccountVerificationSubmission(
  trx: Transaction<Database>,
  input: RecordAccountVerificationSubmissionInput,
): Promise<AccountVerificationSubmissionResult | undefined> {
  assertAccountVerificationReference(input.provider_reference);

  const existing = await lockAccountVerificationById(trx, input);

  if (
    !existing ||
    existing.merchant_payment_provider_account_id === null ||
    existing.dispatch_started_at === null
  ) {
    return undefined;
  }

  if (existing.provider_reference !== null) {
    if (existing.provider_reference !== input.provider_reference) {
      throw new AccountVerificationConflictError();
    }

    return { verification: existing, replayed: true };
  }

  if (existing.status !== "pending") return undefined;

  try {
    const verification = await trx
      .updateTable("account_verifications")
      .set({
        provider_reference: input.provider_reference,
        updated_at: sql<Date>`statement_timestamp()`,
      })
      .where("id", "=", existing.id)
      .where("merchant_id", "=", input.merchant_id)
      .where("account_id", "=", input.account_id)
      .where("payment_provider_id", "=", input.payment_provider_id)
      .where("mode", "=", input.mode)
      .where(
        "merchant_payment_provider_account_id",
        "=",
        existing.merchant_payment_provider_account_id,
      )
      .where("dispatch_started_at", "is not", null)
      .where("provider_reference", "is", null)
      .where("status", "=", "pending")
      .returning(accountVerificationColumns)
      .executeTakeFirstOrThrow();

    return { verification, replayed: false };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505" &&
      "constraint" in error &&
      error.constraint === "account_verifications_provider_reference_key"
    ) {
      throw new AccountVerificationConflictError();
    }

    throw error;
  }
}
