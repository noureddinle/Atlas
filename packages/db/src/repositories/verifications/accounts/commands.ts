import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockRecipientById } from "../../recipients/queries.js";
import { accountVerificationColumns } from "./columns.js";
import { AccountVerificationConflictError } from "./errors.js";
import {
  findAccountVerificationByProviderReference,
  lockAccountVerificationById,
} from "./queries.js";
import type {
  AccountVerification,
  ApplyAccountVerificationResultInput,
  CreateAccountVerificationInput,
} from "./types.js";
import { assertAccountVerificationReference } from "./validation.js";

export async function createAccountVerification(
  trx: Transaction<Database>,
  input: CreateAccountVerificationInput,
): Promise<AccountVerification | undefined> {
  assertAccountVerificationReference(input.provider_reference);
  const account = await lockRecipientById(trx, {
    merchant_id: input.merchant_id,
    recipient_id: input.account_id,
  });
  if (!account || account.disabled_at !== null) return undefined;
  const created = await trx
    .insertInto("account_verifications")
    .values({
      merchant_id: input.merchant_id,
      account_id: input.account_id,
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
    .returning(accountVerificationColumns)
    .executeTakeFirst();
  if (created) return created;

  const existing = await findAccountVerificationByProviderReference(trx, input);
  if (
    !existing ||
    existing.merchant_id !== input.merchant_id ||
    existing.account_id !== input.account_id ||
    existing.method !== input.method
  ) {
    throw new AccountVerificationConflictError();
  }
  return existing;
}

// Authenticated, normalized payment provider results only. Disabled-account callbacks
// may complete history, but eligibility always requires an active account.
export async function applyAccountVerificationResult(
  trx: Transaction<Database>,
  input: ApplyAccountVerificationResultInput,
): Promise<AccountVerification | undefined> {
  assertAccountVerificationReference(input.provider_reference);
  if (input.status !== "verified" && input.status !== "rejected" && input.status !== "expired") {
    throw new RangeError("Payment provider bank result must be verified, rejected or expired");
  }
  const existing = await lockAccountVerificationById(trx, input);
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
    .updateTable("account_verifications")
    .set({ status: input.status, updated_at: sql<Date>`statement_timestamp()` })
    .where("id", "=", input.verification_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("account_id", "=", input.account_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("provider_reference", "=", input.provider_reference)
    .where("status", "=", input.expected_status)
    .returning(accountVerificationColumns)
    .executeTakeFirst();
}
