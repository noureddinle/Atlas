import { describe, expect, it } from "vitest";
import { getConfig } from "../../src/env/load.js";

const env = {
  DATABASE_URL: "postgresql://synthetic:synthetic@localhost/software_test",
  AI_SERVICE_URL: "http://localhost:8000",
  AI_SERVICE_SECRET: "synthetic-internal-secret-for-tests",
  CHAT_TOOL_SIGNING_KEY: "d".repeat(64),
  CRYPTO_KEY_PROVIDER: "local",
  API_KEY_PEPPER: "b".repeat(64),
  BLIND_INDEX_KEY: "c".repeat(64),
  ENCRYPTION_KEY: "a".repeat(64),
  WEB_ORIGIN: "http://localhost:5173",
};
describe("configuration", () => {
  it("includes validated browser-session settings with the existing lifetimes", () => {
    expect(getConfig(env)).toMatchObject({
      AUTH_SESSION_IDLE_TTL_SECONDS: 1800,
      AUTH_SESSION_ABSOLUTE_TTL_SECONDS: 86400,
      AUTH_COOKIE_SAME_SITE: "lax",
    });
    expect(
      getConfig({
        ...env,
        AUTH_SESSION_IDLE_TTL_SECONDS: "600",
        AUTH_SESSION_ABSOLUTE_TTL_SECONDS: "3600",
        AUTH_COOKIE_SAME_SITE: "strict",
      }),
    ).toMatchObject({
      AUTH_SESSION_IDLE_TTL_SECONDS: 600,
      AUTH_SESSION_ABSOLUTE_TTL_SECONDS: 3600,
      AUTH_COOKIE_SAME_SITE: "strict",
    });
  });
  it.each([
    { AUTH_SESSION_IDLE_TTL_SECONDS: "0" },
    { AUTH_SESSION_IDLE_TTL_SECONDS: "3600", AUTH_SESSION_ABSOLUTE_TTL_SECONDS: "600" },
    { AUTH_SESSION_ABSOLUTE_TTL_SECONDS: "2592001" },
    { AUTH_COOKIE_SAME_SITE: "unsupported" },
  ])("rejects invalid browser-session settings %o", (settings) => {
    expect(() => getConfig({ ...env, ...settings })).toThrow("Invalid environment");
  });
  it("requires HTTPS for the production web origin", () => {
    expect(() => getConfig({ ...env, ...production, WEB_ORIGIN: "http://app.example" })).toThrow(
      "HTTPS WEB_ORIGIN",
    );
  });
  it("validates and coerces environment values", () => {
    expect(getConfig({ ...env, PORT: "3001" })).toMatchObject({ PORT: 3001, LOG_LEVEL: "info" });
  });
  it("fails fast without echoing secret values", () => {
    expect(() => getConfig({ AI_SERVICE_SECRET: "do-not-log" })).toThrow(/DATABASE_URL/);
    expect(() => getConfig({ AI_SERVICE_SECRET: "do-not-log" })).not.toThrow(/do-not-log/);
  });
  it.each([
    { PORT: "0" },
    { DATABASE_URL: "https://example.invalid" },
    { WEB_ORIGIN: "http://localhost:5173/" },
    { ENCRYPTION_KEY: "bad" },
  ])("rejects invalid config %o", (invalid) => {
    expect(() => getConfig({ ...env, ...invalid })).toThrow("Invalid environment");
  });
  it("rejects deployed placeholder secrets", () => {
    expect(() =>
      getConfig({ ...env, NODE_ENV: "production", ENCRYPTION_KEY: "0".repeat(64) }),
    ).toThrow("replace development secrets");
  });
});

const keyArn = "arn:aws:kms:eu-west-3:123456789012:key/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
const production = {
  NODE_ENV: "production",
  WEB_ORIGIN: "https://app.example",
  CRYPTO_KEY_PROVIDER: "aws-kms",
  AWS_KMS_KEY_ARN: keyArn,
  AWS_REGION: "eu-west-3",
};

describe("field encryption key provider", () => {
  it("encrypts with AWS KMS in production", () => {
    const config = getConfig({ ...env, ...production });

    expect(config).toMatchObject({
      CRYPTO_KEY_PROVIDER: "aws-kms",
      AWS_KMS_KEY_ARN: keyArn,
      AWS_REGION: "eu-west-3",
    });
    expect(config).not.toHaveProperty("ENCRYPTION_KEY");
  });

  it("accepts AWS KMS without AWS_REGION, which the key ARN already names", () => {
    expect(getConfig({ ...env, ...production, AWS_REGION: undefined })).toMatchObject({
      AWS_KMS_KEY_ARN: keyArn,
    });
  });

  it("refuses a local key in production", () => {
    expect(() => getConfig({ ...env, ...production, CRYPTO_KEY_PROVIDER: "local" })).toThrow(
      "production requires CRYPTO_KEY_PROVIDER=aws-kms",
    );
  });

  it("keeps the local key outside production", () => {
    expect(getConfig(env)).toMatchObject({ CRYPTO_KEY_PROVIDER: "local" });
  });

  it.each([
    ["an alias", "arn:aws:kms:eu-west-3:987654321098:alias/atlas-fields"],
    ["a bare key ID", "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"],
    [
      "another partition",
      "arn:aws-cn:kms:cn-north-1:987654321098:key/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0",
    ],
    ["a short account", "arn:aws:kms:eu-west-3:98765:key/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"],
    ["an invalid key ID", "arn:aws:kms:eu-west-3:987654321098:key/not-a-key-id"],
    ["trailing text", `${keyArn}\n`],
  ])("rejects %s as the key, without echoing it", (_case, arn) => {
    const load = () => getConfig({ ...env, ...production, AWS_KMS_KEY_ARN: arn });

    expect(load).toThrow("AWS_KMS_KEY_ARN: Must be a full AWS KMS key ARN");
    expect(load).not.toThrow("987654321098");
  });

  it("requires the key ARN with AWS KMS", () => {
    expect(() => getConfig({ ...env, ...production, AWS_KMS_KEY_ARN: undefined })).toThrow(
      "AWS_KMS_KEY_ARN",
    );
  });

  it("rejects a key from another region than AWS_REGION", () => {
    expect(() => getConfig({ ...env, ...production, AWS_REGION: "eu-west-1" })).toThrow(
      "AWS_KMS_KEY_ARN: Must be a key in AWS_REGION",
    );
  });

  it.each(["EU-WEST-3", "europe", "eu-west-3a"])("rejects the region %s", (region) => {
    expect(() => getConfig({ ...env, ...production, AWS_REGION: region })).toThrow("AWS_REGION");
  });

  it.each(["gcp-kms", "kms", ""])("rejects the key provider %j", (provider) => {
    expect(() => getConfig({ ...env, CRYPTO_KEY_PROVIDER: provider })).toThrow(
      "CRYPTO_KEY_PROVIDER",
    );
  });

  it("leaves event settings to the worker and webhooks", () => {
    expect(() =>
      getConfig({ ...env, EVENT_BUS_TOPIC: "not-a-topic", EVENT_QUEUE_URL: "not-a-queue" }),
    ).not.toThrow();
    expect(getConfig({ ...env, ...production })).not.toHaveProperty("EVENT_BUS_TOPIC");
  });
});
