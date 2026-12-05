import { z } from "zod";
import { encryptionKeyEnvSchema } from "./crypto.js";
import { databaseEnvSchema, jobQueueEnvSchema, serviceEnvSchema } from "./schema.js";

const pushAuthEnvSchema = z.discriminatedUnion("PUBSUB_PUSH_AUTH", [
  z.object({
    PUBSUB_PUSH_AUTH: z.literal("oidc"),
    /** The audience the push subscription writes into its tokens. */
    PUBSUB_PUSH_AUDIENCE: z.string().trim().min(1).max(2048),
    /** The service account the push subscription signs its tokens as. */
    PUBSUB_PUSH_SERVICE_ACCOUNT: z.email(),
  }),
  // Local development only: the Pub/Sub emulator cannot send Google-signed tokens.
  z.object({ PUBSUB_PUSH_AUTH: z.literal("none") }),
]);

export const webhooksEnvSchema = z
  .object({
    ...databaseEnvSchema.shape,
    ...jobQueueEnvSchema.shape,
    ...serviceEnvSchema.shape,
  })
  // Decrypts each endpoint's signing secret.
  .and(encryptionKeyEnvSchema)
  .and(pushAuthEnvSchema);

export type WebhooksConfig = z.infer<typeof webhooksEnvSchema>;
