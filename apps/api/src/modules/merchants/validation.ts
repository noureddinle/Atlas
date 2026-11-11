import { MerchantParamsSchema } from "@software/contract";
import { AppError } from "@software/shared";

export function parseMerchantId(value: string): string {
  const parsed = MerchantParamsSchema.safeParse({
    merchantId: value,
  });

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid merchant identifier.");
  }

  return parsed.data.merchantId.toLowerCase();
}

export function requireChanges(changes: object): void {
  if (Object.keys(changes).length === 0) {
    throw new AppError("validation_error", "Provide at least one field.");
  }
}
