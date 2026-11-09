import {
  type Settlement as SettlementDto,
  type SettlementLine as SettlementLineDto,
  SettlementLineSchema,
  SettlementSchema,
} from "@software/contract";
import type { Settlement, SettlementLine } from "@software/db";

export function toSettlementDto(settlement: Settlement): SettlementDto {
  if (settlement.mode === null || settlement.wallet_id === null || settlement.settled_at === null) {
    throw new Error("Confirmed settlement metadata is missing");
  }
  return SettlementSchema.parse({
    id: settlement.id,
    merchantId: settlement.merchant_id,
    walletId: settlement.wallet_id,
    mode: settlement.mode,
    currency: settlement.currency,
    periodStart: settlement.period_start.toISOString().slice(0, 10),
    periodEnd: settlement.period_end.toISOString().slice(0, 10),
    grossMinor: settlement.gross_minor.toString(),
    feesMinor: settlement.fees_minor.toString(),
    netMinor: settlement.net_minor.toString(),
    settledAt: settlement.settled_at.toISOString(),
    createdAt: settlement.created_at.toISOString(),
  });
}

export function toSettlementLineDto(line: SettlementLine): SettlementLineDto {
  return SettlementLineSchema.parse({
    id: line.id.toString(),
    settlementId: line.settlement_id,
    paymentId: line.payment_id,
    amountMinor: line.amount_minor.toString(),
    feeMinor: line.fee_minor.toString(),
  });
}
