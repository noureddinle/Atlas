import { SettlementSchema } from "@software/contract";
import type { DatabaseTransaction, RecordConfirmedSettlementInput, Settlement } from "@software/db";
import { appendOutboxEvent } from "@software/db";

export async function appendSettlementEvent(
  trx: DatabaseTransaction,
  settlement: Settlement,
  period: Pick<RecordConfirmedSettlementInput, "period_start" | "period_end">,
): Promise<void> {
  if (settlement.mode === null || settlement.wallet_id === null || settlement.settled_at === null) {
    throw new Error("Confirmed settlement metadata is missing.");
  }
  await appendOutboxEvent(trx, {
    merchant_id: settlement.merchant_id,
    mode: settlement.mode,
    type: "settlement.confirmed",
    data: {
      settlement: SettlementSchema.parse({
        id: settlement.id,
        merchantId: settlement.merchant_id,
        walletId: settlement.wallet_id,
        mode: settlement.mode,
        currency: settlement.currency,
        // SQL DATE labels are preserved from the validated report, independent of process timezone.
        periodStart: period.period_start,
        periodEnd: period.period_end,
        grossMinor: settlement.gross_minor.toString(),
        feesMinor: settlement.fees_minor.toString(),
        netMinor: settlement.net_minor.toString(),
        settledAt: settlement.settled_at.toISOString(),
        createdAt: settlement.created_at.toISOString(),
      }),
    },
  });
}
