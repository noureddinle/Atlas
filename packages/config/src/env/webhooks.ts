import { z } from "zod";
import { databaseEnvSchema, serviceEnvSchema } from "./schema.js";

export const webhooksEnvSchema = z.object({
  ...databaseEnvSchema.shape,
  ...serviceEnvSchema.shape,
});

export type WebhooksConfig = z.infer<typeof webhooksEnvSchema>;