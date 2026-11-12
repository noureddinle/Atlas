import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { CheckoutOriginSchema } from "./schemas.js";

export const CheckoutOriginResponseSchema = z.strictObject({
  checkoutOrigin: CheckoutOriginSchema,
});
export type CheckoutOriginResponse = z.infer<typeof CheckoutOriginResponseSchema>;

export const CheckoutOriginListResponseSchema = pageSchema(CheckoutOriginSchema);
export type CheckoutOriginListResponse = z.infer<typeof CheckoutOriginListResponseSchema>;
