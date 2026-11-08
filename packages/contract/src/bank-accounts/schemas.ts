import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { DisplayNameSchema } from "../common/text.js";

export const BankAccountSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  holderName: DisplayNameSchema,
  bankName: z.string().min(1).max(200).nullable(),
  ribLast4: z.string().regex(/^[0-9]{4}$/),
  isDefault: z.boolean(),
  disabledAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type BankAccount = z.infer<typeof BankAccountSchema>;
