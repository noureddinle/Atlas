import { z } from "zod";
import { pageSchema } from "../common/pagination.js";
import { CustomerDetailsSchema, CustomerSchema } from "./schemas.js";

export const CustomerResponseSchema = z.strictObject({
  customer: CustomerSchema,
});
export type CustomerResponse = z.infer<typeof CustomerResponseSchema>;

export const CustomerDetailsResponseSchema = z.strictObject({
  customer: CustomerDetailsSchema,
});
export type CustomerDetailsResponse = z.infer<
  typeof CustomerDetailsResponseSchema
>;

export const CustomerListResponseSchema = pageSchema(CustomerSchema);
export type CustomerListResponse = z.infer<typeof CustomerListResponseSchema>;