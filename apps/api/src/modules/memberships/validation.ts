import { MembershipParamsSchema, MerchantParamsSchema } from "@software/contract";
import { AppError } from "@software/shared";

export function parseMerchantId(merchantId: string): string {
  const parsed = MerchantParamsSchema.safeParse({ merchantId });

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid merchant identifier.");
  }

  return parsed.data.merchantId.toLowerCase();
}

export function parseMemberIds(merchantId: string, userId: string) {
  const parsed = MembershipParamsSchema.safeParse({
    merchantId,
    userId,
  });

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid membership identifiers.");
  }

  return {
    merchantId: parsed.data.merchantId.toLowerCase(),
    userId: parsed.data.userId.toLowerCase(),
  };
}
