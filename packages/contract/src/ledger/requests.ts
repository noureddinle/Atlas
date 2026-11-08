import type { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantModeParamsSchema } from "../common/params.js";

export const LedgerTransactionParamsSchema = MerchantModeParamsSchema.extend({
  transactionId: UuidSchema,
});
export type LedgerTransactionParams = z.infer<typeof LedgerTransactionParamsSchema>;
