import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { providerAccountColumns } from "./columns.js";
import { lockProviderAccountContext } from "./locking.js";
import type {
  ChangeProviderAccountStatusInput,
  CreateProviderAccountInput,
  ProviderAccount,
  RotateProviderAccountCredentialsInput,
} from "./types.js";
import {
  assertEncryptedProviderAccountCredentials,
  assertExternalMerchantId,
} from "./validation.js";

// A stored association starts inactive. Its payment provider identity is immutable
// through this repository; no upsert may silently rebind an existing account.
export async function createProviderAccount(
  trx: Transaction<Database>,
  input: CreateProviderAccountInput,
): Promise<ProviderAccount | undefined> {
  assertExternalMerchantId(input.external_merchant_id);
  if (input.credentials_encrypted != null)
    assertEncryptedProviderAccountCredentials(input.credentials_encrypted);
  if (!(await lockProviderAccountContext(trx, input))) return undefined;
  return trx
    .insertInto("provider_accounts")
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
    .returning(providerAccountColumns)
    .executeTakeFirst();
}

export async function changeProviderAccountStatus(
  trx: Transaction<Database>,
  input: ChangeProviderAccountStatusInput,
): Promise<ProviderAccount | undefined> {
  if (typeof input.active !== "boolean" || typeof input.expected_active !== "boolean")
    throw new RangeError("Payment provider account status must be boolean");
  const context = await lockProviderAccountContext(trx, input);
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
    .updateTable("provider_accounts")
    .set({ active: input.active })
    .where("merchant_id", "=", input.merchant_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode)
    .where("active", "=", input.expected_active)
    .returning(providerAccountColumns)
    .executeTakeFirst();
}

// Encryption happens in the service; a stale credential snapshot cannot
// overwrite a newer rotation. Include the corresponding audit in this transaction.
export async function rotateProviderAccountCredentials(
  trx: Transaction<Database>,
  input: RotateProviderAccountCredentialsInput,
): Promise<ProviderAccount | undefined> {
  assertEncryptedProviderAccountCredentials(input.credentials_encrypted);
  if (input.expected_credentials_encrypted !== null)
    assertEncryptedProviderAccountCredentials(input.expected_credentials_encrypted);
  if (!(await lockProviderAccountContext(trx, input))) return undefined;
  let query = trx
    .updateTable("provider_accounts")
    .set({ credentials_encrypted: input.credentials_encrypted })
    .where("merchant_id", "=", input.merchant_id)
    .where("payment_provider_id", "=", input.payment_provider_id)
    .where("mode", "=", input.mode);
  query =
    input.expected_credentials_encrypted === null
      ? query.where("credentials_encrypted", "is", null)
      : query.where("credentials_encrypted", "=", input.expected_credentials_encrypted);
  return query.returning(providerAccountColumns).executeTakeFirst();
}
