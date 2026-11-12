import { z } from "zod";
import { PaginationQuerySchema, UuidSchema } from "../common/index.js";
import { ProductParamsSchema } from "../products/index.js";
import { PlanDescriptionSchema, PlanMetadataSchema, PlanNameSchema } from "./schemas.js";

export const PlanParamsSchema = ProductParamsSchema.extend({ planId: UuidSchema });
export type PlanParams = z.infer<typeof PlanParamsSchema>;
export const CreatePlanBodySchema = z.strictObject({
  name: PlanNameSchema,
  description: PlanDescriptionSchema.nullable().optional(),
  metadata: PlanMetadataSchema.optional(),
});
export type CreatePlanBody = z.infer<typeof CreatePlanBodySchema>;
export const UpdatePlanBodySchema = CreatePlanBodySchema.partial().refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  "Provide at least one plan field",
);
export type UpdatePlanBody = z.infer<typeof UpdatePlanBodySchema>;
export const ChangePlanStatusBodySchema = z.strictObject({ active: z.boolean() });
export type ChangePlanStatusBody = z.infer<typeof ChangePlanStatusBodySchema>;
export const ListPlansQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  active: z.enum(["true", "false"]).optional(),
});
export type ListPlansQuery = z.infer<typeof ListPlansQuerySchema>;
