import { z } from "zod";
import { TimestampSchema } from "../common/dates.js";
import { UuidSchema } from "../common/identifiers.js";
import { CurrencySchema, MinorAmountSchema } from "../common/money.js";
import { VerificationLevelSchema } from "../verifications/identity/schemas.js";

export const WalletStatusSchema = z.enum(["active", "frozen", "closed"]);
export type WalletStatus = z.infer<typeof WalletStatusSchema>;

export const WalletSchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  currency: CurrencySchema,
  status: WalletStatusSchema,
  tier: VerificationLevelSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type Wallet = z.infer<typeof WalletSchema>;

export const WalletBalanceSchema = z.strictObject({
  pendingMinor: MinorAmountSchema,
  availableMinor: MinorAmountSchema,
  reservedMinor: MinorAmountSchema,
  potsMinor: MinorAmountSchema,
  earmarkedMinor: MinorAmountSchema,
  freeToPayOutMinor: MinorAmountSchema,
  earmarksOverallocated: z.boolean(),
});
export type WalletBalance = z.infer<typeof WalletBalanceSchema>;

export const WalletLimitsSchema = z.strictObject({
  tier: VerificationLevelSchema,
  maxBalanceMinor: MinorAmountSchema,
  maxMonthlyInMinor: MinorAmountSchema,
  maxSingleTxnMinor: MinorAmountSchema,
  requiresVerifiedRib: z.boolean(),
});
export type WalletLimits = z.infer<typeof WalletLimitsSchema>;
