import type { EventBusMessage } from "@atlas/contract";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSnsEventPublisher, InfraError } from "../../src/index.js";

const TOPIC = "arn:aws:sns:eu-west-3:123456789012:atlas-dev-events";
const message: EventBusMessage = {
  data: '{"id":"bbbbbbbb-bbbb-4bbb-8bbb-000000000001","type":"payment.succeeded"}',
  attributes: { eventId: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001", eventType: "payment.succeeded" },
};

/** A real client whose requests never leave the process. */
function snsClient(reply: (command: PublishCommand) => object | Promise<object>) {
  const client = new SNSClient({ region: "eu-west-3" });
  const sent: PublishCommand[] = [];
  const send = vi.spyOn(client, "send").mockImplementation(async (command) => {
    if (!(command instanceof PublishCommand)) throw new Error("Unexpected SNS command");
    sent.push(command);
    return reply(command);
  });
  return { client, sent, send, destroy: vi.spyOn(client, "destroy") };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SNS event publisher", () => {
  it.each([
    ["a topic name", "atlas-dev-events"],
    ["a FIFO topic", "arn:aws:sns:eu-west-3:123456789012:atlas-dev-events.fifo"],
    ["another partition", "arn:aws-cn:sns:cn-north-1:123456789012:atlas-dev-events"],
    ["a queue ARN", "arn:aws:sqs:eu-west-3:123456789012:atlas-dev-events"],
  ])("refuses %s", (_case, topicArn) => {
    expect(() => createSnsEventPublisher({ topicArn })).toThrow(InfraError);
    expect(() => createSnsEventPublisher({ topicArn })).toThrow("standard SNS topic");
  });

  it("publishes the event body with its id and type as string attributes", async () => {
    const sns = snsClient(() => ({ $metadata: {}, MessageId: "message-1" }));

    await createSnsEventPublisher({ topicArn: TOPIC, client: sns.client }).publish(message);

    expect(sns.sent.map((command) => command.input)).toEqual([
      {
        TopicArn: TOPIC,
        Message: message.data,
        MessageAttributes: {
          eventId: { DataType: "String", StringValue: message.attributes.eventId },
          eventType: { DataType: "String", StringValue: message.attributes.eventType },
        },
      },
    ]);
  });

  it("settles only after SNS answers", async () => {
    let answer: (value: object) => void = () => {};
    const sns = snsClient(
      () =>
        new Promise<object>((resolve) => {
          answer = resolve;
        }),
    );
    let settled = false;
    const publishing = createSnsEventPublisher({ topicArn: TOPIC, client: sns.client })
      .publish(message)
      .then(() => {
        settled = true;
      });

    await vi.waitFor(() => expect(sns.send).toHaveBeenCalledOnce());
    expect(settled).toBe(false);

    answer({ $metadata: {}, MessageId: "message-1" });
    await publishing;
    expect(settled).toBe(true);
  });

  it("fails when SNS does not confirm the message", async () => {
    const sns = snsClient(() => ({ $metadata: {} }));

    await expect(
      createSnsEventPublisher({ topicArn: TOPIC, client: sns.client }).publish(message),
    ).rejects.toMatchObject({ name: "InfraError", code: "backend_unavailable" });
  });

  it("passes SNS failures to the relay, which retries them", async () => {
    const failure = Object.assign(new Error("Rate exceeded"), { name: "ThrottledException" });
    const sns = snsClient(() => {
      throw failure;
    });

    await expect(
      createSnsEventPublisher({ topicArn: TOPIC, client: sns.client }).publish(message),
    ).rejects.toBe(failure);
  });

  it("calls the topic's region with a client it creates, and releases that client", async () => {
    const regions: string[] = [];
    vi.spyOn(SNSClient.prototype, "send").mockImplementation(async function (this: SNSClient) {
      regions.push(await this.config.region());
      return { $metadata: {}, MessageId: "message-1" };
    });
    const destroy = vi.spyOn(SNSClient.prototype, "destroy");
    const publisher = createSnsEventPublisher({
      topicArn: "arn:aws:sns:eu-central-1:123456789012:atlas-dev-events",
    });

    await publisher.publish(message);
    await publisher.close();

    expect(regions).toEqual(["eu-central-1"]);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("leaves an injected client to its owner", async () => {
    const sns = snsClient(() => ({ $metadata: {}, MessageId: "message-1" }));

    await createSnsEventPublisher({ topicArn: TOPIC, client: sns.client }).close();

    expect(sns.destroy).not.toHaveBeenCalled();
  });
});
