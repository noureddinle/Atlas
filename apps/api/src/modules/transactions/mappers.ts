import {
  type Transaction as TransactionDto,
  TransactionSchema,
} from "@atlas/contract";
import type { MerchantTransaction } from "@atlas/db";

export function toTransactionDto(
  transaction: MerchantTransaction,
): TransactionDto {
  return TransactionSchema.parse({
    kind: transaction.kind,
    resourceId: transaction.resource_id,
    merchantId: transaction.merchant_id,
    mode: transaction.mode,
    walletId: transaction.wallet_id,
    direction: transaction.direction,
    status: transaction.status,
    amountMinor: transaction.amount_minor.toString(),
    currency: transaction.currency,
    feeMinor: transaction.fee_minor?.toString() ?? null,
    relatedPaymentId: transaction.related_payment_id,
    createdAt: transaction.created_at.toISOString(),
    updatedAt: transaction.updated_at.toISOString(),
  });
}