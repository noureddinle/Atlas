import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockAccountById } from "../../accounts/queries.js";
import { lockActiveMerchantPaymentProviderAccount } from "../../merchant-payment-provider-accounts/queries.js";
import { accountVerificationColumns } from "./columns.js";
import { lockAccountVerificationById } from "./queries.js";
import type { AccountVerificationDispatchResult, AccountVerificationTarget } from "./types.js";

export async function claimAccountVerificationDispatch(
  trx: Transaction<Database>,
  input: AccountVerificationTarget,
): Promise<AccountVerificationDispatchResult | undefined> {
  const merchantProviderAccount = await lockActiveMerchantPaymentProviderAccount(trx, input);
  const account = await lockAccountById(trx, input);
  if (!account) return undefined;

  const verification = await lockAccountVerificationById(trx, input);
  if (!verification) return undefined;

  if (verification.provider_reference !== null) {
    return { kind: "already_recorded", verification };
  }

  // Keep the provider operation identity across the source/schema rename.
  const providerKey = `software:bank-verification:${verification.mode}:${verification.id}`;

  if (verification.dispatch_started_at !== null) {
    return {
      kind: "recovery_required",
      verification,
      provider_idempotency_key: providerKey,
    };
  }

  if (
    !merchantProviderAccount ||
    merchantProviderAccount.id !== verification.merchant_payment_provider_account_id ||
    account.disabled_at !== null ||
    verification.status !== "pending"
  ) {
    return undefined;
  }

  const claimed = await trx
    .updateTable("account_verifications")
    .set({
      dispatch_started_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .where("id", "=", input.verification_id)
    .where("merchant_id", "=", input.merchant_id)
    .where("account_id", "=", input.account_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode)
    .where("merchant_payment_provider_account_id", "=", merchantProviderAccount.id)
    .where("provider_reference", "is", null)
    .where("dispatch_started_at", "is", null)
    .where("status", "=", "pending")
    .returning(accountVerificationColumns)
    .executeTakeFirstOrThrow();

  return {
    kind: "claimed",
    verification: claimed,
    provider_idempotency_key: providerKey,
  };
}
