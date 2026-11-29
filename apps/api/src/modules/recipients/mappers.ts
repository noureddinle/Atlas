import { type Recipient as RecipientDto, RecipientSchema } from "@atlas/contract";
import type { Recipient } from "@atlas/db";

export function toRecipientDto(recipient: Recipient): RecipientDto {
  return RecipientSchema.parse({
    id: recipient.id,
    merchantId: recipient.merchant_id,
    status: recipient.recipient_status,
    displayName: recipient.display_name,
    holderName: recipient.holder_name,
    bankName: recipient.bank_name,
    ribLast4: recipient.rib_last4,
    confirmedAt: recipient.recipient_confirmed_at?.toISOString() ?? null,
    disabledAt: recipient.disabled_at?.toISOString() ?? null,
    createdAt: recipient.created_at.toISOString(),
    updatedAt: recipient.updated_at.toISOString(),
  });
}
