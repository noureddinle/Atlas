import { z } from "zod";
import { LocaleSchema } from "../common/text.js";

export const AssistantChatBodySchema = z.strictObject({
  message: z.string().min(1).max(4000),
  locale: LocaleSchema.optional(),
  history: z
    .array(
      z.strictObject({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }),
    )
    .max(8)
    .optional(),
});
export type AssistantChatBody = z.infer<typeof AssistantChatBodySchema>;
