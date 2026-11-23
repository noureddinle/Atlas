import type { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantParamsSchema } from "../common/params.js";

export const WalletParamsSchema = MerchantParamsSchema.extend({ walletId: UuidSchema });
export type WalletParams = z.infer<typeof WalletParamsSchema>;
