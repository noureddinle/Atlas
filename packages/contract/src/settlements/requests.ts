import type { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantParamsSchema } from "../common/params.js";

export const SettlementParamsSchema = MerchantParamsSchema.extend({ settlementId: UuidSchema });
export type SettlementParams = z.infer<typeof SettlementParamsSchema>;
