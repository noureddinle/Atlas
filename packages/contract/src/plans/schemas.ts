import { z } from "zod";
import {
  CatalogueDescriptionSchema,
  CatalogueMetadataSchema,
  CatalogueNameSchema,
  EnvironmentModeSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";

export const PlanNameSchema = CatalogueNameSchema;
export const PlanDescriptionSchema = CatalogueDescriptionSchema;
export const PlanMetadataSchema = CatalogueMetadataSchema;
export const PlanSchema = z.strictObject({
  id: UuidSchema,
  productId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  name: PlanNameSchema,
  description: PlanDescriptionSchema.nullable(),
  active: z.boolean(),
  metadata: PlanMetadataSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type Plan = z.infer<typeof PlanSchema>;

export type PlanName = z.infer<typeof PlanNameSchema>;
export type PlanDescription = z.infer<typeof PlanDescriptionSchema>;
export type PlanMetadata = z.infer<typeof PlanMetadataSchema>;
