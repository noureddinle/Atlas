import type { EncryptOptions } from "@atlas/crypto";
import type { RecipientTarget } from "@atlas/db";

export function recipientRibEncryptionOptions(target: RecipientTarget): EncryptOptions {
  const merchantId = target.merchant_id.toLowerCase();
  const recipientId = target.recipient_id.toLowerCase();

  return {
    context: "rib",
    // Recipients keep the authenticated binding of RIBs stored as bank accounts.
    aad: `bank_account:${merchantId}:${recipientId}`,
  };
}
