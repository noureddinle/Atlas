import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { merchantPaymentProviderAccountColumns } from "./columns.js";
import { lockMerchantPaymentProviderContext } from "./locking.js";
import type {
  ChangeMerchantPaymentProviderStatusInput,
  CreateMerchantPaymentProviderAccountInput,
  MerchantPaymentProviderAccount,
  RotateMerchantPaymentProviderCredentialsInput,
} from "./types.js";
import {
  assertEncryptedPaymentProviderCredentials,
  assertExternalMerchantId,
} from "./validation.js";

// A stored association starts inactive. Its payment provider identity is immutable
// through this repository; no upsert may silently rebind an existing account.
export async function createMerchantPaymentProviderAccount(
  trx: Transaction<Database>,
  input: CreateMerchantPaymentProviderAccountInput,
): Promise<MerchantPaymentProviderAccount | undefined> {
  assertExternalMerchantId(input.external_merchant_id);
  if (input.credentials_encrypted != null)
    assertEncryptedPaymentProviderCredentials(input.credentials_encrypted);
  if (!(await lockMerchantPaymentProviderContext(trx, input))) return undefined;
  return trx
    .insertInto("merchant_payment_provider_accounts")
    .values({
      merchant_id: input.merchant_id,
      payment_provider_id: input.payment_provider_id,
      mode: input.mode,
      external_merchant_id: input.external_merchant_id,
      credentials_encrypted: input.credentials_encrypted ?? null,
      active: false,
    })
    .onConflict((conflict) =>
      conflict.columns(["merchant_id", "payment_provider_id", "mode"]).doNothing(),
    )
    .returning(merchantPaymentProviderAccountColumns)
    .executeTakeFirst();
}

export async function changeMerchantPaymentProviderAccountStatus(
  trx: Transaction<Database>,
  input: ChangeMerchantPaymentProviderStatusInput,
): Promise<MerchantPaymentProviderAccount | undefined> {
  if (typeof input.active !== "boolean" || typeof input.expected_active !== "boolean")
    throw new RangeError("Payment provider account status must be boolean");
  const context = await lockMerchantPaymentProviderContext(trx, input);
  if (!context) return undefined;
  if (
    input.active &&
    (!context.paymentProvider.active ||
      context.merchant.status === "suspended" ||
      context.merchant.status === "rejected" ||
      (input.mode === "live" && context.merchant.status !== "approved"))
  )
    return undefined;
  return trx
    .updateTable("merchant_payment_provider_accounts")
    .set({ active: input.active })
    .where("merchant_id", "=", input.merchant_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode)
    .where("active", "=", input.expected_active)
    .returning(merchantPaymentProviderAccountColumns)
    .executeTakeFirst();
}

// Encryption happens in the service; a stale credential snapshot cannot
// overwrite a newer rotation. Include the corresponding audit in this transaction.
export async function rotateMerchantPaymentProviderCredentials(
  trx: Transaction<Database>,
  input: RotateMerchantPaymentProviderCredentialsInput,
): Promise<MerchantPaymentProviderAccount | undefined> {
  assertEncryptedPaymentProviderCredentials(input.credentials_encrypted);
  if (input.expected_credentials_encrypted !== null)
    assertEncryptedPaymentProviderCredentials(input.expected_credentials_encrypted);
  if (!(await lockMerchantPaymentProviderContext(trx, input))) return undefined;
  let query = trx
    .updateTable("merchant_payment_provider_accounts")
    .set({ credentials_encrypted: input.credentials_encrypted })
    .where("merchant_id", "=", input.merchant_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode);
  query =
    input.expected_credentials_encrypted === null
      ? query.where("credentials_encrypted", "is", null)
      : query.where("credentials_encrypted", "=", input.expected_credentials_encrypted);
  return query.returning(merchantPaymentProviderAccountColumns).executeTakeFirst();
}
