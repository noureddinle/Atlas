import {
  ChangeMessageVisibilityCommand,
  DeleteMessageCommand,
  GetQueueAttributesCommand,
  type Message,
  ReceiveMessageCommand,
  SQSClient,
} from "@aws-sdk/client-sqs";
import { assertArgument, InfraError } from "../shared/errors.js";
import type { EventQueue, ReceivedEventMessage } from "./types.js";

/** A standard queue at its regional endpoint. Group 1 is the region the client must call. */
const QUEUE_URL_RE =
  /^https:\/\/sqs\.([a-z]{2}(?:-[a-z]+)+-\d)\.amazonaws\.com\/\d{12}\/[A-Za-z0-9_-]{1,80}$/;
/** The longest long poll SQS allows. */
const WAIT_SECONDS = 20;
/** The most messages one receive can return. */
const MAX_MESSAGES = 10;
const MAX_VISIBILITY_SECONDS = 12 * 60 * 60;

export interface SqsEventQueueOptions {
  /** https://sqs.<region>.amazonaws.com/<account-id>/<queue-name> */
  queueUrl: string;
  /** Injected client, for tests. close() leaves it open: its owner releases it. */
  client?: Pick<SQSClient, "send">;
}

/**
 * The SQS operations an event consumer needs. Credentials come from the SDK's default chain,
 * which is the ECS task role on AWS. The SDK checks the MD5 digest of every received body.
 */
export function createSqsEventQueue({ queueUrl, client }: SqsEventQueueOptions): EventQueue {
  const region = QUEUE_URL_RE.exec(queueUrl)?.[1];
  assertArgument(
    region !== undefined,
    "queueUrl must be https://sqs.<region>.amazonaws.com/<account-id>/<queue-name>",
  );

  let sqs: Pick<SQSClient, "send">;
  let owned: SQSClient | undefined;

  if (client) {
    sqs = client;
  } else {
    // The request timeout must outlast the long poll.
    owned = new SQSClient({
      region,
      requestHandler: {
        connectionTimeout: 3_000,
        requestTimeout: (WAIT_SECONDS + 10) * 1_000,
        throwOnRequestTimeout: true,
      },
    });
    sqs = owned;
  }

  return {
    async visibilityTimeoutSeconds(signal) {
      const { Attributes } = await sqs.send(
        new GetQueueAttributesCommand({
          QueueUrl: queueUrl,
          AttributeNames: ["VisibilityTimeout"],
        }),
        { abortSignal: signal },
      );
      const value = Attributes?.VisibilityTimeout;
      const seconds = Number(value);

      // A zero timeout immediately exposes each receipt to concurrent consumers.
      if (!value || !/^\d{1,5}$/.test(value) || seconds < 1 || seconds > MAX_VISIBILITY_SECONDS) {
        throw new InfraError("backend_unavailable", "Invalid SQS visibility timeout");
      }

      return seconds;
    },

    async receive({ maxMessages, signal }) {
      assertArgument(
        Number.isSafeInteger(maxMessages) && maxMessages >= 1 && maxMessages <= MAX_MESSAGES,
        `maxMessages must be between 1 and ${MAX_MESSAGES}`,
      );

      const { Messages = [] } = await sqs.send(
        new ReceiveMessageCommand({
          QueueUrl: queueUrl,
          MaxNumberOfMessages: maxMessages,
          WaitTimeSeconds: WAIT_SECONDS,
          MessageAttributeNames: ["All"],
          MessageSystemAttributeNames: ["ApproximateReceiveCount"],
        }),
        { abortSignal: signal },
      );

      return Messages.flatMap(toReceivedMessage);
    },

    async delete(receiptHandle) {
      await sqs.send(
        new DeleteMessageCommand({ QueueUrl: queueUrl, ReceiptHandle: receiptHandle }),
      );
    },

    async extendVisibility(receiptHandle, seconds, signal) {
      await sqs.send(
        new ChangeMessageVisibilityCommand({
          QueueUrl: queueUrl,
          ReceiptHandle: receiptHandle,
          VisibilityTimeout: seconds,
        }),
        { abortSignal: signal },
      );
    },

    close() {
      owned?.destroy();
    },
  };
}

/** Drops a message that cannot be acknowledged: it returns after its visibility timeout. */
function toReceivedMessage(message: Message): ReceivedEventMessage[] {
  if (!message.MessageId || !message.ReceiptHandle) return [];

  const attributes: Record<string, string> = {};
  for (const [name, value] of Object.entries(message.MessageAttributes ?? {})) {
    if (value.DataType?.startsWith("String") && value.StringValue !== undefined) {
      attributes[name] = value.StringValue;
    }
  }

  const receiveCount = Number(message.Attributes?.ApproximateReceiveCount);

  return [
    {
      messageId: message.MessageId,
      receiptHandle: message.ReceiptHandle,
      receiveCount: Number.isSafeInteger(receiveCount) ? receiveCount : undefined,
      // A missing body fails event validation like any other malformed one.
      data: message.Body ?? "",
      attributes,
    },
  ];
}
