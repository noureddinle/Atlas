import {
  type RecipientVerification as RecipientVerificationDto,
  RecipientVerificationSchema,
} from "@atlas/contract";
import type { RecipientVerification } from "@atlas/db";

export function toRecipientVerificationDto(
  verification: RecipientVerification,
  paymentProviderCode: string,
): RecipientVerificationDto {
  return RecipientVerificationSchema.parse({
    id: verification.id,
    recipientId: verification.recipient_id,
    merchantId: verification.merchant_id,
    paymentProviderCode,
    method: verification.method,
    status: verification.status,
    createdAt: verification.created_at.toISOString(),
    updatedAt: verification.updated_at.toISOString(),
  });
}
