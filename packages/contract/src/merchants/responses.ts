import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { MerchantMembershipSchema, MerchantSchema, MerchantTaxSettingsSchema } from "./schemas.js";

export const MerchantResponseSchema = z.strictObject({ merchant: MerchantSchema });
export type MerchantResponse = z.infer<typeof MerchantResponseSchema>;

export const MerchantListResponseSchema = pageSchema(MerchantMembershipSchema);
export type MerchantListResponse = z.infer<typeof MerchantListResponseSchema>;

export const MerchantTaxSettingsResponseSchema = z.strictObject({
  taxSettings: MerchantTaxSettingsSchema,
});
export type MerchantTaxSettingsResponse = z.infer<typeof MerchantTaxSettingsResponseSchema>;
