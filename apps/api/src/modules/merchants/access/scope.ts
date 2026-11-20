import { EnvironmentModeSchema, UuidSchema } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import { z } from "zod";
import type { MerchantScope } from "../../auth/identity/index.js";

const merchantScopeSchema = z.object({
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema.optional(),
});

export function parseMerchantScope(params: unknown): MerchantScope {
  const parsed = merchantScopeSchema.safeParse(params);
  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid merchant or mode.");
  }
  return {
    merchantId: parsed.data.merchantId.toLowerCase(),
    ...(parsed.data.mode === undefined ? {} : { mode: parsed.data.mode }),
  };
}
