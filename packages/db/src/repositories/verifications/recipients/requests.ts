import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockActiveProviderAccount } from "../../provider-accounts/queries.js";
import { lockRecipientById } from "../../recipients/queries.js";
import { recipientVerificationColumns } from "./columns.js";
import type { CreateRecipientVerificationRequestInput, RecipientVerification } from "./types.js";

export async function createRecipientVerificationRequest(
  trx: Transaction<Database>,
  input: CreateRecipientVerificationRequestInput,
): Promise<RecipientVerification | undefined> {
  if (input.method !== "name_check" && input.method !== "test_transfer") {
    throw new RangeError("Unknown bank verification method");
  }

  const providerAccount = await lockActiveProviderAccount(trx, input);
  if (!providerAccount) return undefined;

  const recipient = await lockRecipientById(trx, {
    merchant_id: input.merchant_id,
    recipient_id: input.recipient_id,
  });
  if (!recipient || recipient.disabled_at !== null) return undefined;

  return trx
    .insertInto("recipient_verifications")
    .values({
      merchant_id: input.merchant_id,
      recipient_id: input.recipient_id,
      payment_provider_id: input.payment_provider_id,
      provider_account_id: providerAccount.id,
      method: input.method,
      provider_reference: null,
      dispatch_started_at: null,
      status: "pending",
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(recipientVerificationColumns)
    .executeTakeFirstOrThrow();
}
