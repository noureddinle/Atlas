import { z } from "zod";
import { UuidSchema } from "../../common/identifiers.js";

const scope = {
  merchantId: UuidSchema,
  paymentProviderId: z.number().int().min(1).max(32767),
  providerReference: z.string().regex(/^[!-~]{1,255}$/),
};

/** Scoped references only; financial facts come from stored rows or authenticated reports. */
export const ImportSettlementPayloadSchema = z.strictObject({ version: z.literal(1), ...scope });

export type ImportSettlementPayload = z.infer<typeof ImportSettlementPayloadSchema>;
