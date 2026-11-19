import { z } from "zod";
import { ApiKeyPermissionSchema } from "../common/access.js";
import { UuidSchema } from "../common/identifiers.js";
import { MerchantModeParamsSchema } from "../common/params.js";

export const ApiKeyParamsSchema = MerchantModeParamsSchema.extend({ apiKeyId: UuidSchema });
export type ApiKeyParams = z.infer<typeof ApiKeyParamsSchema>;

export const CreateApiKeyBodySchema = z.strictObject({
  label: z.string().min(1).max(100).regex(/\S/),
  permissions: z
    .array(ApiKeyPermissionSchema)
    .min(1)
    .max(ApiKeyPermissionSchema.options.length)
    .refine(
      (values) => new Set(values).size === values.length,
      "Duplicate permissions are not allowed",
    ),
  ttlSeconds: z.number().int().min(60).max(31_536_000),
});
export type CreateApiKeyBody = z.infer<typeof CreateApiKeyBodySchema>;

export const RenameApiKeyBodySchema = z.strictObject({
  label: z.string().min(1).max(100).regex(/\S/),
});
export type RenameApiKeyBody = z.infer<typeof RenameApiKeyBodySchema>;
