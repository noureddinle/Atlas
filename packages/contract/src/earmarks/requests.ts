import { z } from "zod";
import {
  MerchantParamsSchema,
  PaginationQuerySchema,
  UuidSchema,
} from "../common/index.js";
import { EarmarkSchema } from "./schemas.js";

export const EarmarkParamsSchema = MerchantParamsSchema.extend({
  earmarkId: UuidSchema,
});
export type EarmarkParams = z.infer<typeof EarmarkParamsSchema>;

export const CreateEarmarkBodySchema = EarmarkSchema.pick({
  walletId: true,
  name: true,
  amountMinor: true,
}).extend({
  targetAmountMinor: EarmarkSchema.shape.targetAmountMinor.optional(),
});
export type CreateEarmarkBody = z.infer<typeof CreateEarmarkBodySchema>;

export const UpdateEarmarkBodySchema = EarmarkSchema.pick({
  name: true,
  amountMinor: true,
  targetAmountMinor: true,
})
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide at least one earmark field",
  );
export type UpdateEarmarkBody = z.infer<typeof UpdateEarmarkBodySchema>;

export const ListEarmarksQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  walletId: UuidSchema.optional(),
  archived: z.enum(["true", "false"]).optional(),
});
export type ListEarmarksQuery = z.infer<typeof ListEarmarksQuerySchema>;

export const ConvertEarmarkToPotBodySchema = z.strictObject({
  potId: UuidSchema,
});

export type ConvertEarmarkToPotBody = z.infer<
  typeof ConvertEarmarkToPotBodySchema
>;