import { type Earmark as EarmarkDto, EarmarkSchema } from "@atlas/contract";
import type { Earmark } from "@atlas/db";

export function toEarmarkDto(earmark: Earmark): EarmarkDto {
  return EarmarkSchema.parse({
    id: earmark.id,
    merchantId: earmark.merchant_id,
    walletId: earmark.wallet_id,
    name: earmark.name,
    amountMinor: earmark.amount_minor.toString(),
    targetAmountMinor: earmark.target_amount_minor?.toString() ?? null,
    archivedAt: earmark.archived_at?.toISOString() ?? null,
    createdAt: earmark.created_at.toISOString(),
    updatedAt: earmark.updated_at.toISOString(),
  });
}
