import { sql, type Transaction } from "kysely";
import type { Database } from "../../../client/types.js";
import { lockBankAccountById } from "../../accounts/queries.js";
import { lockActiveMerchantPaymentProviderAccount } from "../../merchant-payment-provider-accounts/queries.js";
import { bankVerificationColumns } from "./columns.js";
import type { BankVerification, CreateBankVerificationRequestInput } from "./types.js";

export async function createBankVerificationRequest(
  trx: Transaction<Database>,
  input: CreateBankVerificationRequestInput,
): Promise<BankVerification | undefined> {
  if (input.method !== "name_check" && input.method !== "test_transfer") {
    throw new RangeError("Unknown bank verification method");
  }

  const merchantProviderAccount = await lockActiveMerchantPaymentProviderAccount(trx, input);
  if (!merchantProviderAccount) return undefined;

  const account = await lockBankAccountById(trx, input);
  if (!account || account.disabled_at !== null) return undefined;

  return trx
    .insertInto("bank_account_verifications")
    .values({
      merchant_id: input.merchant_id,
      bank_account_id: input.bank_account_id,
      payment_provider_id: input.payment_provider_id,
      merchant_payment_provider_account_id: merchantProviderAccount.id,
      mode: input.mode,
      method: input.method,
      provider_reference: null,
      dispatch_started_at: null,
      status: "pending",
      created_at: sql<Date>`statement_timestamp()`,
      updated_at: sql<Date>`statement_timestamp()`,
    })
    .returning(bankVerificationColumns)
    .executeTakeFirstOrThrow();
}
