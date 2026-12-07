import { z } from "zod";
import { BillingPositiveMinorAmountSchema } from "../common/billing.js";
import { CatalogueNameSchema } from "../common/catalogue.js";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema } from "../common/money.js";
import { AccountKindSchema, AccountStatusSchema } from "./lifecycle.js";

export const AccountNameSchema = CatalogueNameSchema;
export type AccountName = z.infer<typeof AccountNameSchema>;

const AccountBaseSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  /** The Main account this account belongs to (its own id for a Main account). */
  mainAccountId: UuidSchema,
  mainAccountOpeningId: UuidSchema.nullable(),
  currency: CurrencySchema,
  /** Masked partner account identifier. */
  ribLast4: z
    .string()
    .regex(/^[0-9]{4}$/)
    .nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

/** Main and pot accounts each have their own ledger-backed balance. */
export const AccountSchema = z.discriminatedUnion("kind", [
  AccountBaseSchema.extend({
    kind: AccountKindSchema.extract(["main"]),
    status: AccountStatusSchema.extract(["active", "frozen", "closed"]),
    name: z.null(),
    targetAmountMinor: z.null(),
    closedAt: z.null(),
  }),
  AccountBaseSchema.extend({
    kind: AccountKindSchema.extract(["pot"]),
    status: AccountStatusSchema.exclude(["frozen"]),
    name: AccountNameSchema,
    targetAmountMinor: BillingPositiveMinorAmountSchema.nullable(),
    closedAt: TimestampSchema.nullable(),
  }),
]);
export type Account = z.infer<typeof AccountSchema>;

export const AccountBalanceSchema = z.strictObject({
  /** The account's own ledger balance available for new outgoing money. */
  availableMinor: MinorAmountSchema,
  /** Captured card funds awaiting settlement into Main; always zero for pots. */
  pendingMinor: MinorAmountSchema,
  /** Held for unfinished transfers and payouts funded by this account. */
  reservedMinor: MinorAmountSchema,
});
export type AccountBalance = z.infer<typeof AccountBalanceSchema>;
