import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { PriceSchema } from "./schemas.js";

export const PriceResponseSchema = z.strictObject({ price: PriceSchema });
export type PriceResponse = z.infer<typeof PriceResponseSchema>;
export const PriceListResponseSchema = pageSchema(PriceSchema);
export type PriceListResponse = z.infer<typeof PriceListResponseSchema>;
