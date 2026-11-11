import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { PositiveMinorAmountSchema } from "../common/money.js";
import { PaymentStatusSchema } from "../payments/schemas.js";

const ReferenceSchema = z.string().regex(/^[!-~]{1,255}$/);

const callbackFields = {
  version: z.literal(1),

  /** Stable notification identity computed after authentication. */
  dedupeKey: ReferenceSchema,

  orderRef: ReferenceSchema,
  amountMinor: PositiveMinorAmountSchema,

  /** Reported currency; the worker compares it with the stored payment. */
  currency: z.string().regex(/^[A-Z]{3}$/),

  providerTransactionReference: ReferenceSchema.nullable(),
};

export const PaymentCallbackSchema = z.discriminatedUnion("status", [
  z.strictObject({
    ...callbackFields,
    status: PaymentStatusSchema.extract(["pending", "failed", "canceled"]),
  }),

  z.strictObject({
    ...callbackFields,
    status: z.literal("succeeded"),
    providerTransactionReference: ReferenceSchema,

    /**
     * Stable provider capture time, when available.
     * Otherwise the worker uses the inbox's persisted first receipt time.
     */
    succeededAt: TimestampSchema.nullable(),
  }),
]);

export type PaymentCallback = z.infer<typeof PaymentCallbackSchema>;

/**
 * Schemas validate structure, not authenticity.
 * Adapters authenticate the original request before returning verified data.
 * Rejected payloads/events report whether authentication was established.
 */
export const PaymentCallbackVerificationSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("invalid_signature"),
  }),

  z.strictObject({
    kind: z.enum(["invalid_payload", "unsupported_event"]),

    /** True only after successful authentication; false if not established. */
    signatureValid: z.boolean(),
  }),

  z.strictObject({
    kind: z.literal("verified"),
    callback: PaymentCallbackSchema,
  }),
]);

export type PaymentCallbackVerification = z.infer<typeof PaymentCallbackVerificationSchema>;
