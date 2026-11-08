import { z } from "zod";
import { EnvironmentModeSchema } from "./environment.js";
import { UuidSchema } from "./identifiers.js";

export const MerchantParamsSchema = z.strictObject({ merchantId: UuidSchema });
export type MerchantParams = z.infer<typeof MerchantParamsSchema>;

export const MerchantModeParamsSchema = MerchantParamsSchema.extend({
  mode: EnvironmentModeSchema,
});
export type MerchantModeParams = z.infer<typeof MerchantModeParamsSchema>;
