import { isValidMoroccanRib } from "@atlas/shared";
import { z } from "zod";
import { SecretTokenSchema } from "../auth/schemas.js";
import {
  DisplayNameSchema,
  MerchantParamsSchema,
  PaginationQuerySchema,
  UuidSchema,
} from "../common/index.js";
import { RecipientStatusSchema } from "./schemas.js";

export const RecipientParamsSchema = MerchantParamsSchema.extend({
  recipientId: UuidSchema,
});
export type RecipientParams = z.infer<typeof RecipientParamsSchema>;

export const CreateRecipientBodySchema = z.strictObject({
  displayName: DisplayNameSchema,
  holderName: DisplayNameSchema,
  rib: z
    .string()
    .regex(/^[0-9]{24}$/)
    .refine(isValidMoroccanRib, "RIB control key does not match"),
  bankName: DisplayNameSchema.optional(),
});
export type CreateRecipientBody = z.infer<typeof CreateRecipientBodySchema>;

/** Explicit approval by the session that requested the challenge. */
export const ConfirmRecipientBodySchema = z.strictObject({
  challengeToken: SecretTokenSchema,
});
export type ConfirmRecipientBody = z.infer<typeof ConfirmRecipientBodySchema>;

export const ListRecipientsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  status: RecipientStatusSchema.optional(),
});
export type ListRecipientsQuery = z.infer<typeof ListRecipientsQuerySchema>;
