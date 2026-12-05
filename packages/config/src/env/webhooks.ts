import { z } from "zod";
import { databaseEnvSchema, serviceEnvSchema } from "./schema.js";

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

/** The webhooks service reads only what it uses: none of the API's or worker's secrets. */
export const webhooksEnvSchema = z
  .object({
    ...databaseEnvSchema.shape,
    ...serviceEnvSchema.shape,
  })
  .and(pushAuthEnvSchema);

export type WebhooksConfig = z.infer<typeof webhooksEnvSchema>;
