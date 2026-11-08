import type { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantModeParamsSchema } from "../common/params.js";

export const SettlementParamsSchema = MerchantModeParamsSchema.extend({ settlementId: UuidSchema });
export type SettlementParams = z.infer<typeof SettlementParamsSchema>;
