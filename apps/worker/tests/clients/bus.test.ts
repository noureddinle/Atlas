import { afterEach, describe, expect, it, vi } from "vitest";
import { createConfiguredEventPublisher } from "../../src/clients/index.js";

const topic = "arn:aws:sns:eu-west-3:123456789012:atlas-dev-events";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("configured event publisher", () => {
  it("is absent without EVENT_BUS_TOPIC, so the outbox is not relayed", () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("EVENT_BUS_TOPIC", undefined);

    expect(createConfiguredEventPublisher()).toBeUndefined();
  });

  it("publishes to the SNS topic named in the environment", async () => {
    vi.stubEnv("AWS_REGION", "eu-west-3");
    vi.stubEnv("EVENT_BUS_TOPIC", topic);
    const publisher = createConfiguredEventPublisher();

    expect(publisher).toMatchObject({ publish: expect.any(Function), close: expect.any(Function) });
    await publisher?.close();
  });

  it("refuses a topic that is not an SNS topic ARN", () => {
    vi.stubEnv("EVENT_BUS_TOPIC", "projects/atlas/topics/atlas-dev-events");

    expect(() => createConfiguredEventPublisher()).toThrow("EVENT_BUS_TOPIC");
  });

  it("requires the topic in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("EVENT_BUS_TOPIC", undefined);

    expect(() => createConfiguredEventPublisher()).toThrow("production requires EVENT_BUS_TOPIC");
  });
});
