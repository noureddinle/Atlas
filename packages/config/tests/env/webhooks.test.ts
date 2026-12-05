import { describe, expect, it } from "vitest";
import { getWebhooksConfig } from "../../src/env/load.js";

const DATABASE_URL = "postgresql://atlas:atlas@localhost:5432/atlas";
const local = { CRYPTO_KEY_PROVIDER: "local", ENCRYPTION_KEY: "a".repeat(64) };
const required = { DATABASE_URL, ...local, PUBSUB_PUSH_AUTH: "none" };
const oidc = {
  PUBSUB_PUSH_AUTH: "oidc",
  PUBSUB_PUSH_AUDIENCE: "https://webhooks.atlas.example/pubsub/events",
  PUBSUB_PUSH_SERVICE_ACCOUNT: "atlas-dev-events-push@atlas-dev.iam.gserviceaccount.com",
};
const kms = {
  CRYPTO_KEY_PROVIDER: "gcp-kms",
  GCP_KMS_KEY_NAME: "projects/atlas/locations/europe-west1/keyRings/atlas/cryptoKeys/fields",
};

describe("webhooks service configuration", () => {
  it("needs a database, an encryption key and a push authentication mode", () => {
    expect(getWebhooksConfig(required)).toEqual({
      ...required,
      PORT: 3000,
      NODE_ENV: "development",
      LOG_LEVEL: "info",
    });
  });

  it("loads production settings and ignores other applications' secrets", () => {
    const env = {
      DATABASE_URL,
      ...kms,
      ...oidc,
      JOB_QUEUE_DATABASE_ROLE: "atlas_jobs",
      NODE_ENV: "production",
      PORT: "8080",
      API_KEY_PEPPER: "b".repeat(64),
      AI_SERVICE_SECRET: "not-read",
    };

    expect(getWebhooksConfig(env)).toEqual({
      DATABASE_URL,
      ...kms,
      ...oidc,
      JOB_QUEUE_DATABASE_ROLE: "atlas_jobs",
      NODE_ENV: "production",
      PORT: 8080,
      LOG_LEVEL: "info",
    });
  });

  it("requires OIDC push authentication in production", () => {
    expect(() => getWebhooksConfig({ ...required, NODE_ENV: "production" })).toThrow(
      "PUBSUB_PUSH_AUTH=oidc",
    );
  });

  it.each([
    [{ ...required, DATABASE_URL: undefined }, "DATABASE_URL"],
    [{ ...required, DATABASE_URL: "https://example.invalid" }, "DATABASE_URL"],
    [{ ...required, PORT: "0" }, "PORT"],
    [{ ...required, JOB_QUEUE_DATABASE_ROLE: "Atlas-Jobs" }, "JOB_QUEUE_DATABASE_ROLE"],
    [{ ...required, CRYPTO_KEY_PROVIDER: undefined }, "CRYPTO_KEY_PROVIDER"],
    [{ ...required, ENCRYPTION_KEY: "short" }, "ENCRYPTION_KEY"],
    [{ ...required, ...kms, GCP_KMS_KEY_NAME: "fields" }, "GCP_KMS_KEY_NAME"],
    [{ ...required, PUBSUB_PUSH_AUTH: undefined }, "PUBSUB_PUSH_AUTH"],
    [{ ...required, ...oidc, PUBSUB_PUSH_AUDIENCE: "" }, "PUBSUB_PUSH_AUDIENCE"],
    [{ ...required, ...oidc, PUBSUB_PUSH_SERVICE_ACCOUNT: "push" }, "PUBSUB_PUSH_SERVICE_ACCOUNT"],
  ])("rejects %j", (env, field) => {
    expect(() => getWebhooksConfig(env)).toThrow(field);
  });
});
