import type { WebhooksConfig } from "@atlas/config";
import { OAuth2Client } from "google-auth-library";
import type { PushAuthenticator } from "../modules/fan-out/index.js";

export interface IdTokenVerifier {
  verifyIdToken(options: { idToken: string; audience: string }): Promise<{
    getPayload(): { email?: string; email_verified?: boolean } | undefined;
  }>;
}

export interface GooglePushAuthenticatorOptions {
  audience: string;
  serviceAccount: string;
  client?: IdTokenVerifier;
}

export function createGooglePushAuthenticator({
  audience,
  serviceAccount,
  client = new OAuth2Client(),
}: GooglePushAuthenticatorOptions): PushAuthenticator {
  return {
    async authenticate(authorization) {
      const idToken = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(authorization ?? "")?.[1];

      if (!idToken) return false;

      try {
        // Checks Google's signature, the expiry, the issuer and the audience.
        const payload = (await client.verifyIdToken({ idToken, audience })).getPayload();

        return payload?.email === serviceAccount && payload.email_verified === true;
      } catch {
        // Never log this error: its message can contain the token itself.
        return false;
      }
    },
  };
}

export function createConfiguredPushAuthenticator(config: WebhooksConfig): PushAuthenticator {
  if (config.PUBSUB_PUSH_AUTH === "none") return { authenticate: async () => true };

  return createGooglePushAuthenticator({
    audience: config.PUBSUB_PUSH_AUDIENCE,
    serviceAccount: config.PUBSUB_PUSH_SERVICE_ACCOUNT,
  });
}
