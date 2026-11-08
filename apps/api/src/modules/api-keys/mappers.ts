import {
  type ApiKey as ApiKeyDto,
  ApiKeySchema,
} from "@software/contract";
import type { ApiKey } from "@software/db";

export function toApiKeyDto(key: ApiKey): ApiKeyDto {
  return ApiKeySchema.parse({
    id: key.id,
    merchantId: key.merchant_id,
    mode: key.mode,
    prefix: key.prefix,
    label: key.label,
    permissions: [...key.permissions],
    expiresAt: key.expires_at?.toISOString() ?? null,
    revokedAt: key.revoked_at?.toISOString() ?? null,
    lastUsedAt: key.last_used_at?.toISOString() ?? null,
    createdAt: key.created_at.toISOString(),
  });
}