import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { MerchantCheckoutOriginSchema } from "./schemas.js";

export const MerchantCheckoutOriginResponseSchema = z.strictObject({
  checkoutOrigin: MerchantCheckoutOriginSchema,
});
export type MerchantCheckoutOriginResponse = z.infer<
  typeof MerchantCheckoutOriginResponseSchema
>;

export const MerchantCheckoutOriginListResponseSchema = pageSchema(
  MerchantCheckoutOriginSchema,
);
export type MerchantCheckoutOriginListResponse = z.infer<
  typeof MerchantCheckoutOriginListResponseSchema
>;