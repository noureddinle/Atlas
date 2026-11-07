import type { Transaction } from "kysely";
import type { Database } from "../../client/types.js";
import { merchantAcquirerAccountColumns } from "./columns.js";
import { lockMerchantAcquirerContext } from "./locking.js";
import type {
  ChangeMerchantAcquirerStatusInput,
  CreateMerchantAcquirerAccountInput,
  MerchantAcquirerAccount,
  RotateMerchantAcquirerCredentialsInput,
} from "./types.js";
import { assertEncryptedAcquirerCredentials, assertExternalMerchantId } from "./validation.js";

// A stored association starts inactive. Its partner identity is immutable
// through this repository; no upsert may silently rebind an existing account.
export async function createMerchantAcquirerAccount(
  trx: Transaction<Database>,
  input: CreateMerchantAcquirerAccountInput,
): Promise<MerchantAcquirerAccount | undefined> {
  assertExternalMerchantId(input.external_merchant_id);
  if (input.credentials_encrypted != null)
    assertEncryptedAcquirerCredentials(input.credentials_encrypted);
  if (!(await lockMerchantAcquirerContext(trx, input))) return undefined;
  return trx
    .insertInto("merchant_acquirer_accounts")
    .values({
      merchant_id: input.merchant_id,
      acquirer_id: input.acquirer_id,
      mode: input.mode,
      external_merchant_id: input.external_merchant_id,
      credentials_encrypted: input.credentials_encrypted ?? null,
      active: false,
    })
    .onConflict((conflict) => conflict.columns(["merchant_id", "acquirer_id", "mode"]).doNothing())
    .returning(merchantAcquirerAccountColumns)
    .executeTakeFirst();
}

export async function changeMerchantAcquirerAccountStatus(
  trx: Transaction<Database>,
  input: ChangeMerchantAcquirerStatusInput,
): Promise<MerchantAcquirerAccount | undefined> {
  if (typeof input.active !== "boolean" || typeof input.expected_active !== "boolean")
    throw new RangeError("Partner account status must be boolean");
  const context = await lockMerchantAcquirerContext(trx, input);
  if (!context) return undefined;
  if (
    input.active &&
    (!context.acquirer.active ||
      context.merchant.status === "suspended" ||
      context.merchant.status === "rejected" ||
      (input.mode === "live" && context.merchant.status !== "approved"))
  )
    return undefined;
  return trx
    .updateTable("merchant_acquirer_accounts")
    .set({ active: input.active })
    .where("merchant_id", "=", input.merchant_id)
    .where("acquirer_id", "=", input.acquirer_id)
    .where("mode", "=", input.mode)
    .where("active", "=", input.expected_active)
    .returning(merchantAcquirerAccountColumns)
    .executeTakeFirst();
}

// Encryption happens in the service; a stale credential snapshot cannot
// overwrite a newer rotation. Include the corresponding audit in this transaction.
export async function rotateMerchantAcquirerCredentials(
  trx: Transaction<Database>,
  input: RotateMerchantAcquirerCredentialsInput,
): Promise<MerchantAcquirerAccount | undefined> {
  assertEncryptedAcquirerCredentials(input.credentials_encrypted);
  if (input.expected_credentials_encrypted !== null)
    assertEncryptedAcquirerCredentials(input.expected_credentials_encrypted);
  if (!(await lockMerchantAcquirerContext(trx, input))) return undefined;
  let query = trx
    .updateTable("merchant_acquirer_accounts")
    .set({ credentials_encrypted: input.credentials_encrypted })
    .where("merchant_id", "=", input.merchant_id)
    .where("acquirer_id", "=", input.acquirer_id)
    .where("mode", "=", input.mode);
  query =
    input.expected_credentials_encrypted === null
      ? query.where("credentials_encrypted", "is", null)
      : query.where("credentials_encrypted", "=", input.expected_credentials_encrypted);
  return query.returning(merchantAcquirerAccountColumns).executeTakeFirst();
}
