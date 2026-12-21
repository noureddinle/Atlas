import { describe, expect, it } from "vitest";
import { getEventBusConfig } from "../../src/env/load.js";

const topic = "arn:aws:sns:eu-west-3:123456789012:atlas-dev-events";

describe("worker event bus configuration", () => {
  it("is absent locally, where the outbox sweeper fans events out", () => {
    expect(getEventBusConfig({ NODE_ENV: "development" })).toBeUndefined();
  });

  it("is required in production", () => {
    expect(() => getEventBusConfig({ NODE_ENV: "production" })).toThrow(
      "production requires EVENT_BUS_TOPIC",
    );
  });

  it("reads the SNS topic and the region", () => {
    expect(
      getEventBusConfig({
        NODE_ENV: "production",
        EVENT_BUS_TOPIC: topic,
        AWS_REGION: "eu-west-3",
      }),
    ).toEqual({ EVENT_BUS_TOPIC: topic, AWS_REGION: "eu-west-3" });
    expect(getEventBusConfig({ EVENT_BUS_TOPIC: topic })).toEqual({ EVENT_BUS_TOPIC: topic });
  });

  it.each([
    ["a topic name", "atlas-dev-events"],
    ["a topic path", "projects/atlas/topics/atlas-dev-events"],
    ["a FIFO topic", "arn:aws:sns:eu-west-3:987654321098:atlas-dev-events.fifo"],
    ["another partition", "arn:aws-us-gov:sns:us-gov-west-1:987654321098:atlas-dev-events"],
    ["another service", "arn:aws:sqs:eu-west-3:987654321098:atlas-dev-events"],
    ["a subscription", "arn:aws:sns:eu-west-3:987654321098:atlas-dev-events:0f1e2d3c"],
    ["an empty value", ""],
  ])("rejects %s, without echoing it, even outside production", (_case, value) => {
    const load = () => getEventBusConfig({ EVENT_BUS_TOPIC: value });

    expect(load).toThrow("EVENT_BUS_TOPIC: Must be an SNS topic ARN");
    expect(load).not.toThrow("987654321098");
  });

  it("rejects a topic from another region than AWS_REGION", () => {
    expect(() => getEventBusConfig({ EVENT_BUS_TOPIC: topic, AWS_REGION: "eu-central-1" })).toThrow(
      "EVENT_BUS_TOPIC: Must be a topic in AWS_REGION",
    );
  });

  it("checks the topic against the key region even without AWS_REGION", () => {
    const env = {
      CRYPTO_KEY_PROVIDER: "aws-kms",
      AWS_KMS_KEY_ARN:
        "arn:aws:kms:eu-west-3:123456789012:key/0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0",
      EVENT_BUS_TOPIC: topic,
    };
    expect(getEventBusConfig(env)?.AWS_REGION).toBe("eu-west-3");
    expect(() =>
      getEventBusConfig({ ...env, EVENT_BUS_TOPIC: topic.replace("eu-west-3", "eu-west-1") }),
    ).toThrow("EVENT_BUS_TOPIC");
  });
});
