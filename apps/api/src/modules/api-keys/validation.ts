import {
  type ApiKeyParams,
  ApiKeyParamsSchema,
  type MerchantModeParams,
  MerchantModeParamsSchema,
} from "@atlas/contract";
import type { ApiKeyScope, ApiKeyTarget } from "@atlas/db";
import { AppError } from "@atlas/shared";

export function parseScope(params: MerchantModeParams): ApiKeyScope {
  const parsed = MerchantModeParamsSchema.safeParse(params);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid merchant or mode.");
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
  };
}

export function parseTarget(params: ApiKeyParams): ApiKeyTarget {
  const parsed = ApiKeyParamsSchema.safeParse(params);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid API key identifiers.");
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    mode: parsed.data.mode,
    api_key_id: parsed.data.apiKeyId.toLowerCase(),
  };
}
