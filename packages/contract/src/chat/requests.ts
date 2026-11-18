import { z } from "zod";
import { MerchantModeParamsSchema, UuidSchema } from "../common/index.js";
import { LocaleSchema } from "../common/text.js";

export const ChatBodySchema = z.strictObject({
  message: z.string().min(1).max(4000),
  locale: LocaleSchema.optional(),
  history: z
    .array(
      z.strictObject({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }),
    )
    .max(8)
    .optional(),
});
export type ChatBody = z.infer<typeof ChatBodySchema>;

export const CreateChatRunBodySchema = ChatBodySchema;
export type CreateChatRunBody = z.infer<typeof CreateChatRunBodySchema>;

export const ChatRunParamsSchema = MerchantModeParamsSchema.extend({
  chatRunId: UuidSchema,
});
export type ChatRunParams = z.infer<typeof ChatRunParamsSchema>;
