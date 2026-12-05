import { describe, expect, it } from "vitest";
import { getWebhooksConfig } from "../../src/env/load.js";

const DATABASE_URL = "postgresql://atlas:atlas@localhost:5432/atlas";
const oidc = {
  PUBSUB_PUSH_AUTH: "oidc",
  PUBSUB_PUSH_AUDIENCE: "https://webhooks.atlas.example/pubsub/events",
  PUBSUB_PUSH_SERVICE_ACCOUNT: "atlas-dev-events-push@atlas-dev.iam.gserviceaccount.com",
};

describe("webhooks service configuration", () => {
  it("needs a database and a push authentication mode, and defaults the rest", () => {
    expect(getWebhooksConfig({ DATABASE_URL, PUBSUB_PUSH_AUTH: "none" })).toEqual({
      DATABASE_URL,
      PORT: 3000,
      NODE_ENV: "development",
      LOG_LEVEL: "info",
      PUBSUB_PUSH_AUTH: "none",
    });
  });

  it("loads OIDC push authentication and ignores other applications' settings", () => {
    expect(
      getWebhooksConfig({ DATABASE_URL, ...oidc, PORT: "8080", AI_SERVICE_SECRET: "not-read" }),
    ).toEqual({ DATABASE_URL, ...oidc, PORT: 8080, NODE_ENV: "development", LOG_LEVEL: "info" });
  });

  it("requires OIDC push authentication in production", () => {
    expect(() =>
      getWebhooksConfig({ DATABASE_URL, NODE_ENV: "production", PUBSUB_PUSH_AUTH: "none" }),
    ).toThrow("PUBSUB_PUSH_AUTH=oidc");
    expect(getWebhooksConfig({ DATABASE_URL, NODE_ENV: "production", ...oidc })).toMatchObject(
      oidc,
    );
  });

  it.each([
    [{ PUBSUB_PUSH_AUTH: "none" }, "DATABASE_URL"],
    [{ DATABASE_URL: "https://example.invalid", PUBSUB_PUSH_AUTH: "none" }, "DATABASE_URL"],
    [{ DATABASE_URL, PUBSUB_PUSH_AUTH: "none", PORT: "0" }, "PORT"],
    [{ DATABASE_URL }, "PUBSUB_PUSH_AUTH"],
    [{ DATABASE_URL, ...oidc, PUBSUB_PUSH_AUDIENCE: "" }, "PUBSUB_PUSH_AUDIENCE"],
    [{ DATABASE_URL, ...oidc, PUBSUB_PUSH_SERVICE_ACCOUNT: "push" }, "PUBSUB_PUSH_SERVICE_ACCOUNT"],
  ])("rejects %j", (env, field) => {
    expect(() => getWebhooksConfig(env)).toThrow(field);
  });
});
