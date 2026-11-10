import { z } from "zod";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { AssistantReadToolSchema } from "./tools.js";

export const AssistantGrantScopeSchema = z.strictObject({
  userId: UuidSchema,
  sessionId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
});
export type AssistantGrantScope = z.infer<typeof AssistantGrantScopeSchema>;

export const AssistantGrantChannelSchema = z.enum(["chat", "voice"]);
export type AssistantGrantChannel = z.infer<typeof AssistantGrantChannelSchema>;

export const AssistantGrantClaimsSchema = AssistantGrantScopeSchema.extend({
  audience: z.literal("assistant-tools"),
  channel: AssistantGrantChannelSchema,
  tools: z
    .array(AssistantReadToolSchema)
    .min(1)
    .max(AssistantReadToolSchema.options.length),
  grantId: UuidSchema,
  issuedAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
});
export type AssistantGrantClaims = z.infer<typeof AssistantGrantClaimsSchema>;