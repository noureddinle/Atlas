import {
  type BankVerification as BankVerificationDto,
  BankVerificationSchema,
} from "@software/contract";
import type { BankVerification } from "@software/db";

export function toBankVerificationDto(
  verification: BankVerification,
  paymentProviderCode: string,
): BankVerificationDto {
  return BankVerificationSchema.parse({
    id: verification.id,
    bankAccountId: verification.bank_account_id,
    merchantId: verification.merchant_id,
    mode: verification.mode,
    paymentProviderCode,
    method: verification.method,
    status: verification.status,
    createdAt: verification.created_at.toISOString(),
    updatedAt: verification.updated_at.toISOString(),
  });
}