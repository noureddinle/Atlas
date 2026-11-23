import { z } from "zod";
import { UuidSchema } from "./identifiers.js";

export const MerchantParamsSchema = z.strictObject({ merchantId: UuidSchema });
export type MerchantParams = z.infer<typeof MerchantParamsSchema>;
