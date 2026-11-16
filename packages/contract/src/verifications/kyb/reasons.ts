import { z } from "zod";

const FixableMessageKeySchema = z.enum([
  "kyb.update_company_name",
  "kyb.update_registration",
  "kyb.provide_owner_information",
  "kyb.complete_owner_verification",
  "kyb.replace_document",
  "kyb.clarify_activity",
]);

const NonFixableMessageKeySchema = z.enum([
  "kyb.verification_pending",
  "kyb.verification_rejected",
]);

export const KybMerchantMessageKeySchema = z.enum([
  ...FixableMessageKeySchema.options,
  ...NonFixableMessageKeySchema.options,
]);

export type KybMerchantMessageKey = z.infer<
  typeof KybMerchantMessageKeySchema
>;

/** Public API reason. Contains no internal screening findings. */
export const KybMerchantReasonSchema = z.discriminatedUnion("fixable", [
  z.strictObject({
    messageKey: FixableMessageKeySchema,
    fixable: z.literal(true),
  }),
  z.strictObject({
    messageKey: NonFixableMessageKeySchema,
    fixable: z.literal(false),
  }),
]);

export type KybMerchantReason = z.infer<typeof KybMerchantReasonSchema>;