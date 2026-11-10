import { z } from "zod";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";

export const AssistantScopeSchema = z.strictObject({
  userId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  toolToken: z
    .string()
    .min(1)
    .max(2048)
    .regex(/^[!-~]+$/),
});
export type AssistantScope = z.infer<typeof AssistantScopeSchema>;