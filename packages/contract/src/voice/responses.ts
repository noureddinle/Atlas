import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { VoiceTokenSchema } from "./schemas.js";

export const VoiceTokenResponseSchema = z.strictObject({
  token: VoiceTokenSchema,
  expiresAt: TimestampSchema,
  websocketUrl: z.url({ protocol: /^wss?$/ }).max(2048),
});
export type VoiceTokenResponse = z.infer<typeof VoiceTokenResponseSchema>;
