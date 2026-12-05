import { toEventBusMessage } from "@atlas/contract";
import { describe, expect, it } from "vitest";
import { decodePushEnvelope } from "../../../src/modules/fan-out/envelope.js";
import { event, pushBody } from "../../support/events.js";

describe("Pub/Sub push envelope", () => {
  it("decodes the event and the delivery details", () => {
    expect(decodePushEnvelope(pushBody())).toEqual({
      event,
      messageId: "1234567890",
      subscription: "projects/atlas-dev/subscriptions/atlas-dev-events-webhooks",
      deliveryAttempt: 1,
    });
  });

  it("omits the attempt when the subscription has no dead-letter policy", () => {
    const { deliveryAttempt: _attempt, ...body } = pushBody();

    expect(decodePushEnvelope(body)).not.toHaveProperty("deliveryAttempt");
  });

  const message = toEventBusMessage(event);

  it.each([
    ["no body", undefined],
    ["no message", { subscription: "projects/p/subscriptions/s" }],
    ["data that is not base64", { ...pushBody(), message: { ...pushBody().message, data: "%%" } }],
    ["data that is not an event", pushBody({ ...message, data: "{}" })],
    [
      "attributes that disagree with the event",
      pushBody({
        ...message,
        attributes: { ...message.attributes, eventId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" },
      }),
    ],
  ])("rejects %s", (_case, body) => {
    expect(decodePushEnvelope(body)).toBeUndefined();
  });
});
