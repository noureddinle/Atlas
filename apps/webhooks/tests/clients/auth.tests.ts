import { describe, expect, it, vi } from "vitest";
import {
  createConfiguredPushAuthenticator,
  createGooglePushAuthenticator,
} from "../../src/clients/auth.js";

const audience = "https://webhooks.atlas.example/pubsub/events";
const serviceAccount = "atlas-dev-events-push@atlas-dev.iam.gserviceaccount.com";
const token = "header.payload.signature";

function google(result: { email?: string; email_verified?: boolean } | undefined | Error) {
  const verifyIdToken = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return { getPayload: () => result };
  });
  const authenticator = createGooglePushAuthenticator({
    audience,
    serviceAccount,
    client: { verifyIdToken },
  });

  return { verifyIdToken, authenticate: authenticator.authenticate };
}

describe("Google push authentication", () => {
  it("accepts a verified token from our push service account, for our audience", async () => {
    const t = google({ email: serviceAccount, email_verified: true });

    await expect(t.authenticate(`Bearer ${token}`)).resolves.toBe(true);
    expect(t.verifyIdToken).toHaveBeenCalledWith({ idToken: token, audience });
  });

  it.each([
    [
      "another service account",
      { email: "other@atlas-dev.iam.gserviceaccount.com", email_verified: true },
    ],
    ["an unverified email", { email: serviceAccount, email_verified: false }],
    ["no payload", undefined],
    ["a token Google rejects", new Error(`Invalid token signature: ${token}`)],
  ])("rejects %s", async (_case, result) => {
    await expect(google(result).authenticate(`Bearer ${token}`)).resolves.toBe(false);
  });

  it.each([undefined, "", "Basic dXNlcjpwYXNz", "Bearer", "Bearer not-a-jwt", `bearer ${token}`])(
    "rejects the header %j without calling Google",
    async (authorization) => {
      const t = google({ email: serviceAccount, email_verified: true });

      await expect(t.authenticate(authorization)).resolves.toBe(false);
      expect(t.verifyIdToken).not.toHaveBeenCalled();
    },
  );

  it("lets every request through only when authentication is configured off", async () => {
    const config = {
      DATABASE_URL: "postgresql://atlas@localhost/atlas",
      PORT: 3001,
      NODE_ENV: "development",
      LOG_LEVEL: "silent",
      PUBSUB_PUSH_AUTH: "none",
    } as const;

    await expect(createConfiguredPushAuthenticator(config).authenticate(undefined)).resolves.toBe(
      true,
    );
  });
});
