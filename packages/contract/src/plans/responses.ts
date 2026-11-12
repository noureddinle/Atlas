import { z } from "zod";
import { pageSchema } from "../common/index.js";
import { PlanSchema } from "./schemas.js";

export const PlanResponseSchema = z.strictObject({ plan: PlanSchema });
export type PlanResponse = z.infer<typeof PlanResponseSchema>;
export const PlanListResponseSchema = pageSchema(PlanSchema);
export type PlanListResponse = z.infer<typeof PlanListResponseSchema>;
