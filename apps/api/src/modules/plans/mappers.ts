import type { Plan as PlanDto } from "@software/contract";
import { PlanSchema } from "@software/contract";
import type { Plan } from "@software/db";

export function toPlanDto(plan: Plan): PlanDto {
  return PlanSchema.parse({
    id: plan.id,
    productId: plan.product_id,
    merchantId: plan.merchant_id,
    mode: plan.mode,
    name: plan.name,
    description: plan.description,
    active: plan.active,
    metadata: plan.metadata,
    createdAt: plan.created_at.toISOString(),
    updatedAt: plan.updated_at.toISOString(),
  });
}