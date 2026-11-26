import { z } from "zod";
import {
  BillingPositiveMinorAmountSchema,
  MerchantParamsSchema,
  PaginationQuerySchema,
  UuidSchema,
} from "../common/index.js";
import { PotNameSchema, PotStatusSchema } from "./schemas.js";
import {
  PotTransferDirectionSchema,
  PotTransferStatusSchema,
} from "./transfers.js";

export const PotParamsSchema = MerchantParamsSchema.extend({
  potId: UuidSchema,
});
export type PotParams = z.infer<typeof PotParamsSchema>;

export const PotTransferParamsSchema = PotParamsSchema.extend({
  transferId: UuidSchema,
});
export type PotTransferParams = z.infer<typeof PotTransferParamsSchema>;

export const CreatePotBodySchema = z.strictObject({
  walletId: UuidSchema,
  name: PotNameSchema,
  targetAmountMinor: BillingPositiveMinorAmountSchema.nullable().optional(),
});
export type CreatePotBody = z.infer<typeof CreatePotBodySchema>;

export const UpdatePotBodySchema = z
  .strictObject({
    name: PotNameSchema.optional(),
    targetAmountMinor: BillingPositiveMinorAmountSchema.nullable().optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide at least one pot field",
  );
export type UpdatePotBody = z.infer<typeof UpdatePotBodySchema>;

export const ListPotsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  walletId: UuidSchema.optional(),
  status: PotStatusSchema.optional(),
});
export type ListPotsQuery = z.infer<typeof ListPotsQuerySchema>;

export const CreatePotTransferBodySchema = z.strictObject({
  direction: PotTransferDirectionSchema,
  amountMinor: BillingPositiveMinorAmountSchema,
});
export type CreatePotTransferBody = z.infer<
  typeof CreatePotTransferBodySchema
>;

export const ListPotTransfersQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  status: PotTransferStatusSchema.optional(),
  direction: PotTransferDirectionSchema.optional(),
});
export type ListPotTransfersQuery = z.infer<
  typeof ListPotTransfersQuerySchema
>;