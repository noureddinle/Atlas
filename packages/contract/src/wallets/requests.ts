import type { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantModeParamsSchema } from "../common/params.js";

export const WalletParamsSchema = MerchantModeParamsSchema.extend({ walletId: UuidSchema });
export type WalletParams = z.infer<typeof WalletParamsSchema>;
