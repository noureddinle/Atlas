import { z } from "zod";
import { ApiKeyPermissionSchema } from "../common/access.js";
import { TimestampSchema } from "../common/dates.js";
import { EnvironmentModeSchema } from "../common/environment.js";
import { UuidSchema } from "../common/identifiers.js";

export const ApiKeySchema = z.strictObject({
  id: UuidSchema,
  merchantId: UuidSchema,
  mode: EnvironmentModeSchema,
  prefix: z.string().regex(/^sk_(?:test|live)_[A-Za-z0-9]{8}$/),
  label: z.string().min(1).max(100),
  permissions: z.array(ApiKeyPermissionSchema).max(ApiKeyPermissionSchema.options.length),
  expiresAt: TimestampSchema.nullable(),
  revokedAt: TimestampSchema.nullable(),
  lastUsedAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
});
export type ApiKey = z.infer<typeof ApiKeySchema>;

export const ApiKeySecretSchema = z
  .string()
  .min(32)
  .max(256)
  .regex(/^sk_(?:test|live)_[A-Za-z0-9]{32}$/);
export type ApiKeySecret = z.infer<typeof ApiKeySecretSchema>;
