import {
  type Pot as PotDto,
  type PotBalance as PotBalanceDto,
  PotBalanceSchema,
  PotSchema,
  type PotTransfer as PotTransferDto,
  PotTransferSchema,
} from "@atlas/contract";
import type { Pot, PotBalance, PotTransfer } from "@atlas/db";

export function toPotDto(pot: Pot): PotDto {
  return PotSchema.parse({
    id: pot.id,
    merchantId: pot.merchant_id,
    walletId: pot.wallet_id,
    name: pot.name,
    status: pot.status,
    currency: pot.currency,
    targetAmountMinor: pot.target_amount_minor?.toString() ?? null,
    closedAt: pot.closed_at?.toISOString() ?? null,
    createdAt: pot.created_at.toISOString(),
    updatedAt: pot.updated_at.toISOString(),
  });
}

export function toPotBalanceDto(balance: PotBalance): PotBalanceDto {
  return PotBalanceSchema.parse({
    availableMinor: balance.available_minor.toString(),
    reservedMinor: balance.reserved_minor.toString(),
  });
}

export function toPotTransferDto(transfer: PotTransfer): PotTransferDto {
  return PotTransferSchema.parse({
    id: transfer.id,
    merchantId: transfer.merchant_id,
    walletId: transfer.wallet_id,
    potId: transfer.pot_id,
    direction: transfer.direction,
    status: transfer.status,
    amountMinor: transfer.amount_minor.toString(),
    currency: transfer.currency,
    failureCode: transfer.failure_code,
    startedAt: transfer.started_at?.toISOString() ?? null,
    completedAt: transfer.completed_at?.toISOString() ?? null,
    createdAt: transfer.created_at.toISOString(),
    updatedAt: transfer.updated_at.toISOString(),
  });
}