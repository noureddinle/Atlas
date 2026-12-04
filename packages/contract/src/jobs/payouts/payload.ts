import { z } from "zod";
import { TimestampSchema } from "../../common/dates.js";
import { UuidSchema } from "../../common/identifiers.js";

export const ProcessPayoutPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  payoutId: UuidSchema,
});

export type ProcessPayoutPayload = z.infer<typeof ProcessPayoutPayloadSchema>;

export const RecoverPayoutsPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({
      staleBefore: TimestampSchema,
      afterPayoutId: UuidSchema,
    })
    .optional(),
});

export type RecoverPayoutsPayload = z.infer<typeof RecoverPayoutsPayloadSchema>;

export const PollPayoutReturnsPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({
      since: TimestampSchema,
      page: z.string().regex(/^[!-~]{1,512}$/),
    })
    .optional(),
});

export type PollPayoutReturnsPayload = z.infer<typeof PollPayoutReturnsPayloadSchema>;
