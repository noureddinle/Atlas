import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockActiveProviderAccount } from "../../provider-accounts/queries.js";
import { lockRecipientById } from "../../recipients/queries.js";
import { recipientVerificationColumns } from "./columns.js";
import { lockRecipientVerificationById } from "./queries.js";
import type { RecipientVerificationDispatchResult, RecipientVerificationTarget } from "./types.js";

export async function claimRecipientVerificationDispatch(
  trx: Transaction<Database>,
  input: RecipientVerificationTarget,
): Promise<RecipientVerificationDispatchResult | undefined> {
  const providerAccount = await lockActiveProviderAccount(trx, input);
  const recipient = await lockRecipientById(trx, {
    merchant_id: input.merchant_id,
    recipient_id: input.recipient_id,
  });
  if (!recipient) return undefined;

  const verification = await lockRecipientVerificationById(trx, input);
  if (!verification) return undefined;

  if (verification.provider_reference !== null) {
    return { kind: "already_recorded", verification };
  }

  const providerKey = `software:account-verification:${verification.id}`;

  if (verification.dispatch_started_at !== null) {
    return {
      kind: "recovery_required",
      verification,
      provider_idempotency_key: providerKey,
    };
  }

  if (
    !providerAccount ||
    providerAccount.id !== verification.provider_account_id ||
    recipient.disabled_at !== null ||
    verification.status !== "pending"
  ) {
    return undefined;
  }

  const claimed = await trx
    .updateTable("recipient_verifications")
    .set({
      dispatch_started_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("id", "=", input.verification_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("recipient_id", "=", input.recipient_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("provider_account_id", "=", providerAccount.id)
    .where("provider_reference", "is", null)
    .where("dispatch_started_at", "is", null)
    .where("status", "=", "pending")
    .returning(recipientVerificationColumns)
    .executeTakeFirstOrThrow();

  return {
    kind: "claimed",
    verification: claimed,
    provider_idempotency_key: providerKey,
  };
}
