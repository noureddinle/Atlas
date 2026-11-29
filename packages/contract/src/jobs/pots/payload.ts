import { z } from "zod";
import { TimestampSchema } from "../../common/dates.js";
import { UuidSchema } from "../../common/identifiers.js";

export const ProcessPotOpeningPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  potId: UuidSchema,
});

export type ProcessPotOpeningPayload = z.infer<typeof ProcessPotOpeningPayloadSchema>;

export const RecoverPotOpeningsPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({
      staleBefore: TimestampSchema,
      afterPotId: UuidSchema,
    })
    .optional(),
});

export type RecoverPotOpeningsPayload = z.infer<typeof RecoverPotOpeningsPayloadSchema>;

export const ProcessPotClosurePayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  potId: UuidSchema,
});

export type ProcessPotClosurePayload = z.infer<typeof ProcessPotClosurePayloadSchema>;

export const RecoverPotClosuresPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({
      staleBefore: TimestampSchema,
      afterPotId: UuidSchema,
    })
    .optional(),
});

export type RecoverPotClosuresPayload = z.infer<typeof RecoverPotClosuresPayloadSchema>;

export const ProcessPotTransferPayloadSchema = z.strictObject({
  version: z.literal(1),
  merchantId: UuidSchema,
  /** A pot account of the transfer (its source pot when it has one). */
  potId: UuidSchema,
  potTransferId: UuidSchema,
});

export type ProcessPotTransferPayload = z.infer<typeof ProcessPotTransferPayloadSchema>;

export const RecoverPotTransfersPayloadSchema = z.strictObject({
  version: z.literal(1),
  cursor: z
    .strictObject({
      staleBefore: TimestampSchema,
      afterPotTransferId: UuidSchema,
    })
    .optional(),
});

export type RecoverPotTransfersPayload = z.infer<typeof RecoverPotTransfersPayloadSchema>;
