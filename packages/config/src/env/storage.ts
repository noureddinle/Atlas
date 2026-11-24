import { z } from "zod";

const credential = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[\x21-\x7E]+$/);

export const storageEnvSchema = z.object({
  R2_ACCOUNT_ID: z
    .string()
    .regex(/^[a-f0-9]{32}$/, "Must be a 32-character lowercase hexadecimal account ID"),

  R2_BUCKET: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/, "Must be a valid R2 bucket name"),

  R2_ACCESS_KEY_ID: credential,
  R2_SECRET_ACCESS_KEY: credential,

  R2_TIMEOUT_MS: z.coerce.number().int().min(1).max(120_000).optional(),
});

export type StorageConfig = z.infer<typeof storageEnvSchema>;
