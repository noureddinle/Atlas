import type { EncryptOptions } from "@software/crypto";
import type { BankAccountTarget } from "@software/db";

export function bankAccountRibEncryptionOptions(
  target: BankAccountTarget,
): EncryptOptions {
  const merchantId = target.merchant_id.toLowerCase();
  const accountId = target.bank_account_id.toLowerCase();

  return {
    context: "rib",
    aad: `bank_account:${merchantId}:${accountId}`,
  };
}