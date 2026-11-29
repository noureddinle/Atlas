import { z } from "zod";
import { MfaProofSchema, SecretTokenSchema } from "../auth/index.js";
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
  rib: z.string().regex(/^[0-9]{24}$/),
  bankName: DisplayNameSchema.optional(),
});
export type CreateRecipientBody = z.infer<typeof CreateRecipientBodySchema>;

export const ConfirmRecipientBodySchema = z.strictObject({
  challengeToken: SecretTokenSchema,
  proof: MfaProofSchema,
});
export type ConfirmRecipientBody = z.infer<typeof ConfirmRecipientBodySchema>;

export const ListRecipientsQuerySchema = PaginationQuerySchema.extend({
  cursor: UuidSchema.optional(),
  status: RecipientStatusSchema.optional(),
});
export type ListRecipientsQuery = z.infer<typeof ListRecipientsQuerySchema>;