import {
  type Wallet as WalletDto,
  type WalletBalance as WalletBalanceDto,
  WalletBalanceSchema,
  type WalletLimits as WalletLimitsDto,
  WalletLimitsSchema,
  WalletSchema,
} from "@software/contract";
import type {
  Wallet,
  WalletBalance,
  WalletTierLimits,
} from "@software/db";

export function toWalletDto(wallet: Wallet): WalletDto {
  return WalletSchema.parse({
    id: wallet.id,
    merchantId: wallet.merchant_id,
    mode: wallet.mode,
    currency: wallet.currency,
    status: wallet.status,
    tier: wallet.tier,
    createdAt: wallet.created_at.toISOString(),
    updatedAt: wallet.updated_at.toISOString(),
  });
}

export function toWalletBalanceDto(
  wallet: WalletBalance,
): WalletBalanceDto {
  return WalletBalanceSchema.parse({
    pendingMinor: wallet.pending_minor.toString(),
    availableMinor: wallet.available_minor.toString(),
    reservedMinor: wallet.reserved_minor.toString(),
  });
}

export function toWalletLimitsDto(
  limits: WalletTierLimits,
): WalletLimitsDto {
  return WalletLimitsSchema.parse({
    tier: limits.tier,
    maxBalanceMinor: limits.max_balance_minor.toString(),
    maxMonthlyInMinor: limits.max_monthly_in_minor.toString(),
    maxSingleTxnMinor: limits.max_single_txn_minor.toString(),
    requiresVerifiedRib: limits.requires_verified_rib,
  });
}