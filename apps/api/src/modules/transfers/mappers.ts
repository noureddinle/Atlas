import { type Transfer as TransferDto, TransferSchema } from "@atlas/contract";
import type { PotTransfer } from "@atlas/db";

/** A NULL pot endpoint is the wallet's Main account, whose account id is the wallet id. */
export function toTransferDto(transfer: PotTransfer): TransferDto {
  return TransferSchema.parse({
    id: transfer.id,
    merchantId: transfer.merchant_id,
    mainAccountId: transfer.wallet_id,
    sourceAccountId: transfer.source_pot_id ?? transfer.wallet_id,
    destinationAccountId: transfer.destination_pot_id ?? transfer.wallet_id,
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
