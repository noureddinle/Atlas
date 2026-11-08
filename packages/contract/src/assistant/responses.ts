import { z } from "zod";
import { AssistantActionCardSchema, AssistantCitationSchema } from "./schemas.js";

export const AssistantChatResponseSchema = z.strictObject({
  reply: z.string().min(1).max(16_000),
  citations: z.array(AssistantCitationSchema).max(20),
  actions: z.array(AssistantActionCardSchema).max(5),
});
export type AssistantChatResponse = z.infer<typeof AssistantChatResponseSchema>;
