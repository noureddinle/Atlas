import { z } from "zod";
import { encryptionKeyEnvSchema } from "./crypto.js";
import { eventQueueEnvSchema } from "./event-bus.js";
import { databaseEnvSchema, jobQueueEnvSchema, serviceEnvSchema } from "./schema.js";

export const webhooksEnvSchema = z
  .object({
    ...databaseEnvSchema.shape,
    ...jobQueueEnvSchema.shape,
    ...serviceEnvSchema.shape,
  })
  .and(eventQueueEnvSchema)
  // Decrypts each endpoint's signing secret.
  .and(encryptionKeyEnvSchema);

export type WebhooksConfig = z.infer<typeof webhooksEnvSchema>;
