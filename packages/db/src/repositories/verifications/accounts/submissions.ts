import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { bankVerificationColumns } from "./columns.js";
import { BankVerificationConflictError } from "./errors.js";
import { lockBankVerificationById } from "./queries.js";
import type {
  BankVerificationSubmissionResult,
  RecordBankVerificationSubmissionInput,
} from "./types.js";
import { assertBankVerificationReference } from "./validation.js";

// Trusted gateway responses or recovery results only.
// Propagate errors so the caller rolls back the transaction.
export async function recordBankVerificationSubmission(
  trx: Transaction<Database>,
  input: RecordBankVerificationSubmissionInput,
): Promise<BankVerificationSubmissionResult | undefined> {
  assertBankVerificationReference(input.provider_reference);

  const existing = await lockBankVerificationById(trx, input);

  if (
    !existing ||
    existing.merchant_payment_provider_account_id === null ||
    existing.dispatch_started_at === null
  ) {
    return undefined;
  }

  if (existing.provider_reference !== null) {
    if (existing.provider_reference !== input.provider_reference) {
      throw new BankVerificationConflictError();
    }

    return { verification: existing, replayed: true };
  }

  if (existing.status !== "pending") return undefined;

  try {
    const verification = await trx
      .updateTable("bank_account_verifications")
      .set({
        provider_reference: input.provider_reference,
        updated_at: sql<Date>`statement_timestamp()`,
      })
      .where("id", "=", existing.id)
      .where("merchant_id", "=", input.merchant_id)
      .where("bank_account_id", "=", input.bank_account_id)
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
      .returning(bankVerificationColumns)
      .executeTakeFirstOrThrow();

    return { verification, replayed: false };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "23505" &&
      "constraint" in error &&
      error.constraint === "bank_account_verifications_provider_reference_key"
    ) {
      throw new BankVerificationConflictError();
    }

    throw error;
  }
}
