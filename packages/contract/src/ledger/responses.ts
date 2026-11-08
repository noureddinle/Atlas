import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { LedgerTransactionSchema, WalletLedgerEntrySchema } from "./schemas.js";

export const LedgerTransactionResponseSchema = z.strictObject({
  transaction: LedgerTransactionSchema,
});
export type LedgerTransactionResponse = z.infer<typeof LedgerTransactionResponseSchema>;

export const LedgerTransactionListResponseSchema = pageSchema(LedgerTransactionSchema);
export type LedgerTransactionListResponse = z.infer<typeof LedgerTransactionListResponseSchema>;

export const WalletLedgerEntryListResponseSchema = pageSchema(WalletLedgerEntrySchema);
export type WalletLedgerEntryListResponse = z.infer<typeof WalletLedgerEntryListResponseSchema>;
