import type { EncryptOptions } from "@software/crypto";
import type { AccountTarget } from "@software/db";

export function accountRibEncryptionOptions(target: AccountTarget): EncryptOptions {
  const merchantId = target.merchant_id.toLowerCase();
  const accountId = target.account_id.toLowerCase();

  return {
    context: "rib",
    // Keep the authenticated binding of existing encrypted RIBs after renaming.
    aad: `bank_account:${merchantId}:${accountId}`,
  };
}
