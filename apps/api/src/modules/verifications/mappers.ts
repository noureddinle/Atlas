import {
  type RecipientVerification as RecipientVerificationDto,
  RecipientVerificationSchema,
} from "@atlas/contract";
import type { AccountVerification } from "@atlas/db";

export function toRecipientVerificationDto(
  verification: AccountVerification,
  paymentProviderCode: string,
): RecipientVerificationDto {
  return RecipientVerificationSchema.parse({
    id: verification.id,
    recipientId: verification.account_id,
    merchantId: verification.merchant_id,
    paymentProviderCode,
    method: verification.method,
    status: verification.status,
    createdAt: verification.created_at.toISOString(),
    updatedAt: verification.updated_at.toISOString(),
  });
}
