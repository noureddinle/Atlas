import {
  type ApiKeyParams,
  ApiKeyParamsSchema,
  type MerchantParams,
  MerchantParamsSchema,
} from "@atlas/contract";
import type { ApiKeyScope, ApiKeyTarget } from "@atlas/db";
import { AppError } from "@atlas/shared";

export function parseScope(params: MerchantParams): ApiKeyScope {
  const parsed = MerchantParamsSchema.safeParse(params);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid merchant identifier.");
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
  };
}

export function parseTarget(params: ApiKeyParams): ApiKeyTarget {
  const parsed = ApiKeyParamsSchema.safeParse(params);

  if (!parsed.success) {
    throw new AppError("validation_error", "Invalid API key identifiers.");
  }

  return {
    merchant_id: parsed.data.merchantId.toLowerCase(),
    api_key_id: parsed.data.apiKeyId.toLowerCase(),
  };
}
