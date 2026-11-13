import {
  type AccountVerification as AccountVerificationDto,
  AccountVerificationSchema,
} from "@software/contract";
import type { AccountVerification } from "@software/db";

export function toAccountVerificationDto(
  verification: AccountVerification,
  paymentProviderCode: string,
): AccountVerificationDto {
  return AccountVerificationSchema.parse({
    id: verification.id,
    accountId: verification.account_id,
    merchantId: verification.merchant_id,
    mode: verification.mode,
    paymentProviderCode,
    method: verification.method,
    status: verification.status,
    createdAt: verification.created_at.toISOString(),
    updatedAt: verification.updated_at.toISOString(),
  });
}
