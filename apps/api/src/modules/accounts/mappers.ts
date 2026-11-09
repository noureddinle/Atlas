import {
  type BankAccount as BankAccountDto,
  BankAccountSchema,
} from "@software/contract";
import type { BankAccount } from "@software/db";

export function toBankAccountDto(
  account: BankAccount,
): BankAccountDto {
  return BankAccountSchema.parse({
    id: account.id,
    merchantId: account.merchant_id,
    holderName: account.holder_name,
    bankName: account.bank_name,
    ribLast4: account.rib_last4,
    isDefault: account.is_default,
    disabledAt: account.disabled_at?.toISOString() ?? null,
    createdAt: account.created_at.toISOString(),
    updatedAt: account.updated_at.toISOString(),
  });
}