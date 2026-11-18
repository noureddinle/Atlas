import { z } from "zod";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";
import { ChatReadToolSchema } from "./tools.js";

export const ChatGrantScopeSchema = z.strictObject({
  userId: UuidSchema,
  sessionId: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
});
export type ChatGrantScope = z.infer<typeof ChatGrantScopeSchema>;

export const ChatGrantChannelSchema = z.enum(["chat", "voice"]);
export type ChatGrantChannel = z.infer<typeof ChatGrantChannelSchema>;

export const ChatGrantClaimsSchema = ChatGrantScopeSchema.extend({
  audience: z.literal("chat-tools"),
  channel: ChatGrantChannelSchema,
  tools: z.array(ChatReadToolSchema).min(1).max(ChatReadToolSchema.options.length),
  grantId: UuidSchema,
  issuedAt: z.number().int().nonnegative(),
  expiresAt: z.number().int().nonnegative(),
});
export type ChatGrantClaims = z.infer<typeof ChatGrantClaimsSchema>;
