import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { TaxRateSchema } from "./schemas.js";

export const TaxRateResponseSchema = z.strictObject({
  taxRate: TaxRateSchema,
});
export type TaxRateResponse = z.infer<typeof TaxRateResponseSchema>;

export const TaxRateListResponseSchema = pageSchema(TaxRateSchema);
export type TaxRateListResponse = z.infer<typeof TaxRateListResponseSchema>;
