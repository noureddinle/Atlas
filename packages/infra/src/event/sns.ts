import type { EventBusMessage } from "@atlas/contract";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { assertArgument, InfraError } from "../shared/errors.js";
import type { EventPublisher } from "./types.js";

/** A standard topic ARN. Group 1 is the region the client must call. */
const TOPIC_ARN_RE = /^arn:aws:sns:([a-z]{2}(?:-[a-z]+)+-\d):\d{12}:[A-Za-z0-9_-]{1,256}$/;

export interface SnsEventPublisherOptions {
  /** A standard topic: FIFO topics need a message group this publisher does not send. */
  topicArn: string;
  /** Injected client, for tests. close() leaves it open: its owner releases it. */
  client?: Pick<SNSClient, "send">;
}

/**
 * Publishes the event JSON unchanged as the message body, with eventId and eventType as string
 * message attributes. A raw-delivery SQS subscription receives exactly that body and those
 * attributes. Credentials come from the SDK's default chain, which is the ECS task role on AWS.
 * The SDK retries throttling and transient errors; the outbox relay retries whatever still fails.
 */
export function createSnsEventPublisher({
  topicArn,
  client,
}: SnsEventPublisherOptions): EventPublisher {
  const region = TOPIC_ARN_RE.exec(topicArn)?.[1];
  assertArgument(region !== undefined, "topicArn must be the ARN of a standard SNS topic");

  let sns: Pick<SNSClient, "send">;
  let owned: SNSClient | undefined;

  if (client) {
    sns = client;
  } else {
    // A hung call fails instead of holding the relay; the SDK retries it.
    owned = new SNSClient({
      region,
      requestHandler: {
        connectionTimeout: 3_000,
        requestTimeout: 10_000,
        throwOnRequestTimeout: true,
      },
    });
    sns = owned;
  }

  return {
    async publish(message: EventBusMessage) {
      const result = await sns.send(
        new PublishCommand({
          TopicArn: topicArn,
          Message: message.data,
          MessageAttributes: {
            eventId: { DataType: "String", StringValue: message.attributes.eventId },
            eventType: { DataType: "String", StringValue: message.attributes.eventType },
          },
        }),
      );

      // SNS assigns the message ID once it has stored the message.
      if (!result.MessageId) {
        throw new InfraError("backend_unavailable", "SNS did not confirm the published event");
      }
    },
    async close() {
      owned?.destroy();
    },
  };
}
