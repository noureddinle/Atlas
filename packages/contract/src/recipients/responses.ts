import { z } from "zod";
import { SecretTokenSchema } from "../auth/index.js";
import {
  pageSchema,
  TimestampSchema,
  UuidSchema,
} from "../common/index.js";
import { RecipientSchema } from "./schemas.js";

export const RecipientResponseSchema = z.strictObject({
  recipient: RecipientSchema,
});
export type RecipientResponse = z.infer<typeof RecipientResponseSchema>;

export const RecipientListResponseSchema = pageSchema(RecipientSchema);
export type RecipientListResponse = z.infer<typeof RecipientListResponseSchema>;

export const RecipientConfirmationChallengeResponseSchema = z.strictObject({
  recipientId: UuidSchema,
  challengeToken: SecretTokenSchema,
  expiresAt: TimestampSchema,
});
export type RecipientConfirmationChallengeResponse = z.infer<
  typeof RecipientConfirmationChallengeResponseSchema
>;