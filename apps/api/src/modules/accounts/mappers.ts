import {
  type AccountBalance as AccountBalanceDto,
  AccountBalanceSchema,
  type Account as AccountDto,
  AccountSchema,
} from "@atlas/contract";
import type { Account, AccountBalance } from "@atlas/db";

export function toAccountDto(account: Account): AccountDto {
  return AccountSchema.parse({
    id: account.id,
    merchantId: account.merchant_id,
    mainAccountId: account.wallet_id,
    mainAccountOpeningId: account.main_account_opening_id,
    kind: account.kind,
    name: account.name,
    status: account.status,
    currency: account.currency,
    targetAmountMinor: account.target_amount_minor?.toString() ?? null,
    ribLast4: account.rib_last4,
    closedAt: account.closed_at?.toISOString() ?? null,
    createdAt: account.created_at.toISOString(),
    updatedAt: account.updated_at.toISOString(),
  });
}

export function toAccountBalanceDto(balance: AccountBalance): AccountBalanceDto {
  return AccountBalanceSchema.parse({
    availableMinor: balance.available_minor.toString(),
    pendingMinor: balance.pending_minor.toString(),
    reservedMinor: balance.reserved_minor.toString(),
  });
}
