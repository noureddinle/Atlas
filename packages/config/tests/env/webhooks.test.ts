import { describe, expect, it } from "vitest";
import { getWebhooksConfig } from "../../src/env/load.js";

const DATABASE_URL = "postgresql://atlas:atlas@localhost:5432/atlas";
const local = { CRYPTO_KEY_PROVIDER: "local", ENCRYPTION_KEY: "a".repeat(64) };
const required = { DATABASE_URL, ...local };
const kms = {
  CRYPTO_KEY_PROVIDER: "aws-kms",
  AWS_KMS_KEY_ARN: "arn:aws:kms:eu-west-3:123456789012:key/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0",
};
const queue = {
  EVENT_QUEUE_URL: "https://sqs.eu-west-3.amazonaws.com/123456789012/atlas-dev-webhook-events",
};
const production = {
  DATABASE_URL,
  ...kms,
  ...queue,
  AWS_REGION: "eu-west-3",
  NODE_ENV: "production",
};

describe("webhooks service configuration", () => {
  it("needs a database and an encryption key", () => {
    expect(getWebhooksConfig(required)).toEqual({
      ...required,
      PORT: 3000,
      NODE_ENV: "development",
      LOG_LEVEL: "info",
    });
  });

  it("consumes a queue when one is configured outside production", () => {
    expect(getWebhooksConfig({ ...required, ...queue })).toMatchObject(queue);
  });

  it("loads production settings and ignores other applications' settings", () => {
    const env = {
      ...production,
      JOB_QUEUE_DATABASE_ROLE: "atlas_jobs",
      PORT: "8080",
      API_KEY_PEPPER: "b".repeat(64),
      AI_SERVICE_SECRET: "not-read",
      EVENT_BUS_TOPIC: "arn:aws:sns:eu-west-3:123456789012:atlas-dev-events",
    };

    expect(getWebhooksConfig(env)).toEqual({
      ...production,
      JOB_QUEUE_DATABASE_ROLE: "atlas_jobs",
      PORT: 8080,
      LOG_LEVEL: "info",
    });
  });

  it("requires AWS KMS in production", () => {
    expect(() => getWebhooksConfig({ ...production, ...local })).toThrow(
      "production requires CRYPTO_KEY_PROVIDER=aws-kms",
    );
  });

  it("requires the event queue in production", () => {
    expect(() => getWebhooksConfig({ ...production, EVENT_QUEUE_URL: undefined })).toThrow(
      "production requires EVENT_QUEUE_URL",
    );
  });

  it.each([
    [{ ...required, DATABASE_URL: undefined }, "DATABASE_URL"],
    [{ ...required, DATABASE_URL: "https://example.invalid" }, "DATABASE_URL"],
    [{ ...required, PORT: "0" }, "PORT"],
    [{ ...required, JOB_QUEUE_DATABASE_ROLE: "Atlas-Jobs" }, "JOB_QUEUE_DATABASE_ROLE"],
    [{ ...required, CRYPTO_KEY_PROVIDER: undefined }, "CRYPTO_KEY_PROVIDER"],
    [{ ...required, CRYPTO_KEY_PROVIDER: "gcp-kms" }, "CRYPTO_KEY_PROVIDER"],
    [{ ...required, ENCRYPTION_KEY: "short" }, "ENCRYPTION_KEY"],
    [{ ...required, ...kms, AWS_KMS_KEY_ARN: "alias/atlas" }, "AWS_KMS_KEY_ARN"],
    [{ ...production, AWS_REGION: "eu-west-1" }, "AWS_KMS_KEY_ARN: Must be a key in AWS_REGION"],
    [{ ...production, AWS_REGION: "Paris" }, "AWS_REGION"],
  ])("rejects %j", (env, field) => {
    expect(() => getWebhooksConfig(env)).toThrow(field);
  });

  it.each([
    ["plain HTTP", "http://sqs.eu-west-3.amazonaws.com/987654321098/atlas-dev-webhook-events"],
    ["another host", "https://sqs.example.com/987654321098/atlas-dev-webhook-events"],
    [
      "a legacy endpoint",
      "https://eu-west-3.queue.amazonaws.com/987654321098/atlas-dev-webhook-events",
    ],
    [
      "a FIFO queue",
      "https://sqs.eu-west-3.amazonaws.com/987654321098/atlas-dev-webhook-events.fifo",
    ],
    ["a query", "https://sqs.eu-west-3.amazonaws.com/987654321098/atlas-dev-webhook-events?x=1"],
    [
      "credentials",
      "https://user:pass@sqs.eu-west-3.amazonaws.com/987654321098/atlas-dev-webhook-events",
    ],
    ["a queue ARN", "arn:aws:sqs:eu-west-3:987654321098:atlas-dev-webhook-events"],
  ])("rejects %s as the queue, without echoing it, even outside production", (_case, url) => {
    const load = () => getWebhooksConfig({ ...required, EVENT_QUEUE_URL: url });

    expect(load).toThrow("EVENT_QUEUE_URL: Must be an SQS queue URL");
    expect(load).not.toThrow("987654321098");
  });

  it("rejects a queue from another region than AWS_REGION", () => {
    expect(() => getWebhooksConfig({ ...required, ...queue, AWS_REGION: "eu-central-1" })).toThrow(
      "EVENT_QUEUE_URL: Must be a queue in AWS_REGION",
    );
  });

  it("checks the queue against the key region even without AWS_REGION", () => {
    const env = { ...production, AWS_REGION: undefined };
    expect(getWebhooksConfig(env).AWS_REGION).toBe("eu-west-3");
    expect(() =>
      getWebhooksConfig({
        ...env,
        EVENT_QUEUE_URL: queue.EVENT_QUEUE_URL.replace("eu-west-3", "eu-west-1"),
      }),
    ).toThrow("EVENT_QUEUE_URL");
  });
});
