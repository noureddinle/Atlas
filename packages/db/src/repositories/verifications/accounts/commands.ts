import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockBankAccountById } from "../../accounts/queries.js";
import { bankVerificationColumns } from "./columns.js";
import { BankVerificationConflictError } from "./errors.js";
import { findBankVerificationByProviderReference, lockBankVerificationById } from "./queries.js";
import type {
  ApplyBankVerificationResultInput,
  BankVerification,
  CreateBankVerificationInput,
} from "./types.js";
import { assertBankVerificationReference } from "./validation.js";

export async function createBankVerification(
  trx: Transaction<Database>,
  input: CreateBankVerificationInput,
): Promise<BankVerification | undefined> {
  assertBankVerificationReference(input.provider_reference);
  const account = await lockBankAccountById(trx, input);
  if (!account || account.disabled_at !== null) return undefined;
  const created = await trx
    .insertInto("bank_account_verifications")
    .values({
      merchant_id: input.merchant_id,
      bank_account_id: input.bank_account_id,
      payment_provider_id: input.payment_provider_id,
      mode: input.mode,
      method: input.method,
      provider_reference: input.provider_reference,
      status: "pending",
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .onConflict((conflict) =>
      conflict.columns(["payment_provider_id", "mode", "provider_reference"]).doNothing(),
    )
    .returning(bankVerificationColumns)
    .executeTakeFirst();
  if (created) return created;

  const existing = await findBankVerificationByProviderReference(trx, input);
  if (
    !existing ||
    existing.merchant_id !== input.merchant_id ||
    existing.bank_account_id !== input.bank_account_id ||
    existing.method !== input.method
  ) {
    throw new BankVerificationConflictError();
  }
  return existing;
}

// Authenticated, normalized payment provider results only. Disabled-account callbacks
// may complete history, but eligibility always requires an active account.
export async function applyBankVerificationResult(
  trx: Transaction<Database>,
  input: ApplyBankVerificationResultInput,
): Promise<BankVerification | undefined> {
  assertBankVerificationReference(input.provider_reference);
  if (input.status !== "verified" && input.status !== "rejected" && input.status !== "expired") {
    throw new RangeError("Payment provider bank result must be verified, rejected or expired");
  }
  const existing = await lockBankVerificationById(trx, input);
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
    .updateTable("bank_account_verifications")
    .set({ status: input.status, updated_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", input.verification_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("bank_account_id", "=", input.bank_account_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode)
    .where("provider_reference", "=", input.provider_reference)
    .where("status", "=", input.expected_status)
    .returning(bankVerificationColumns)
    .executeTakeFirst();
}
