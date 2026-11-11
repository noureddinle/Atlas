import { z } from "zod";
import { UuidSchema } from "../common/identifiers.js";
import { PaginationQuerySchema } from "../common/pagination.js";
import { MerchantModeParamsSchema } from "../common/params.js";
import {
  DisplayNameSchema,
  EmailSchema,
  PhoneSchema,
} from "../common/text.js";
import {
  CustomerExternalReferenceSchema,
  CustomerMetadataSchema,
} from "./schemas.js";

export const CustomerParamsSchema = MerchantModeParamsSchema.extend({
  customerId: UuidSchema,
});
export type CustomerParams = z.infer<typeof CustomerParamsSchema>;

export const CreateCustomerBodySchema = z.strictObject({
  name: DisplayNameSchema.nullable().optional(),
  email: EmailSchema.nullable().optional(),
  phone: PhoneSchema.nullable().optional(),
  externalReference: CustomerExternalReferenceSchema.nullable().optional(),
  metadata: CustomerMetadataSchema.optional(),
});
export type CreateCustomerBody = z.infer<typeof CreateCustomerBodySchema>;

export const UpdateCustomerBodySchema = CreateCustomerBodySchema.refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  "Provide at least one customer field",
);
export type UpdateCustomerBody = z.infer<typeof UpdateCustomerBodySchema>;

export const ListCustomersQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  includeAnonymized: z.enum(["true", "false"]).optional(),
});
export type ListCustomersQuery = z.infer<typeof ListCustomersQuerySchema>;

export const ListCustomerPaymentsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
});
export type ListCustomerPaymentsQuery = z.infer<
  typeof ListCustomerPaymentsQuerySchema
>;