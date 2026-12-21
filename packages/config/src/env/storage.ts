import { z } from "zod";
import { awsRegionSchema } from "./aws.js";

export const storageEnvSchema = z.object({
  AWS_REGION: awsRegionSchema,

  S3_BUCKET: z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/,
      "Must be a valid Atlas S3 bucket name",
    ),

  S3_TIMEOUT_MS: z.coerce.number().int().min(1).max(120_000).optional(),
});

export type StorageConfig = z.infer<typeof storageEnvSchema>;