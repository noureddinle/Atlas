import {
  type LedgerTransaction as LedgerTransactionDto,
  LedgerTransactionSchema,
  type WalletLedgerEntry as WalletLedgerEntryDto,
  WalletLedgerEntrySchema,
} from "@atlas/contract";
import type { LedgerTransaction, WalletLedgerEntry } from "@atlas/db";

export function toLedgerTransactionDto(transaction: LedgerTransaction): LedgerTransactionDto {
  return LedgerTransactionSchema.parse({
    id: transaction.id,
    merchantId: transaction.merchant_id,
    type: transaction.type,
    paymentId: transaction.payment_id,
    refundId: transaction.refund_id,
    payoutId: transaction.payout_id,
    potTransferId: transaction.pot_transfer_id,
    reversalOf: transaction.reversal_of,
    postedAt: transaction.posted_at.toISOString(),
  });
}

export function toWalletLedgerEntryDto(entry: WalletLedgerEntry): WalletLedgerEntryDto {
  return WalletLedgerEntrySchema.parse({
    id: entry.id.toString(),
    transactionId: entry.transaction_id,
    walletId: entry.wallet_id,
    bucket: entry.bucket,
    direction: entry.direction,
    amountMinor: entry.amount_minor.toString(),
    currency: entry.currency,
    createdAt: entry.created_at.toISOString(),
  });
}
