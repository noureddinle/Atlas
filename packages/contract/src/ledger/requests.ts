import type { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantParamsSchema } from "../common/params.js";

export const LedgerTransactionParamsSchema = MerchantParamsSchema.extend({
  transactionId: UuidSchema,
});
export type LedgerTransactionParams = z.infer<typeof LedgerTransactionParamsSchema>;
