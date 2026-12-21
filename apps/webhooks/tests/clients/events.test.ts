import { describe, expect, it } from "vitest";
import { createConfiguredEventQueue } from "../../src/clients/index.js";

describe("configured event queue", () => {
  it("is absent without EVENT_QUEUE_URL, so the outbox sweeper fans out alone", () => {
    expect(createConfiguredEventQueue({})).toBeUndefined();
  });

  it("consumes the configured SQS queue", () => {
    const queue = createConfiguredEventQueue({
      EVENT_QUEUE_URL: "https://sqs.eu-west-3.amazonaws.com/123456789012/atlas-dev-webhook-events",
    });

    expect(queue).toMatchObject({
      visibilityTimeoutSeconds: expect.any(Function),
      receive: expect.any(Function),
      delete: expect.any(Function),
      extendVisibility: expect.any(Function),
    });
    queue?.close();
  });
});
