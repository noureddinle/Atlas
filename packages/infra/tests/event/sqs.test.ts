import {
  ChangeMessageVisibilityCommand,
  DeleteMessageCommand,
  GetQueueAttributesCommand,
  ReceiveMessageCommand,
  SQSClient,
} from "@aws-sdk/client-sqs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSqsEventQueue, InfraError } from "../../src/index.js";

const QUEUE = "https://sqs.eu-west-3.amazonaws.com/123456789012/atlas-dev-webhook-events";
const signal = new AbortController().signal;

type Sent =
  | ChangeMessageVisibilityCommand
  | DeleteMessageCommand
  | GetQueueAttributesCommand
  | ReceiveMessageCommand;

/** A real client whose requests never leave the process. */
function sqsClient(reply: (command: Sent) => object | Promise<object> = () => ({ $metadata: {} })) {
  const client = new SQSClient({ region: "eu-west-3" });
  const sent: { command: Sent; abortSignal: AbortSignal | undefined }[] = [];
  const send = vi.spyOn(client, "send").mockImplementation(async (command, options) => {
    if (
      !(
        command instanceof ChangeMessageVisibilityCommand ||
        command instanceof DeleteMessageCommand ||
        command instanceof GetQueueAttributesCommand ||
        command instanceof ReceiveMessageCommand
      )
    ) {
      throw new Error("Unexpected SQS command");
    }
    const abortSignal = options && "abortSignal" in options ? options.abortSignal : undefined;
    sent.push({
      command,
      abortSignal: abortSignal instanceof AbortSignal ? abortSignal : undefined,
    });
    return reply(command);
  });
  return { client, sent, send, destroy: vi.spyOn(client, "destroy") };
}

function queueWith(reply: Parameters<typeof sqsClient>[0]) {
  const sqs = sqsClient(reply);
  return { sqs, queue: createSqsEventQueue({ queueUrl: QUEUE, client: sqs.client }) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SQS event queue configuration", () => {
  it.each([
    ["plain HTTP", "http://sqs.eu-west-3.amazonaws.com/123456789012/atlas-dev-webhook-events"],
    ["another host", "https://sqs.eu-west-3.example.com/123456789012/atlas-dev-webhook-events"],
    ["a FIFO queue", "https://sqs.eu-west-3.amazonaws.com/123456789012/events.fifo"],
    ["a queue ARN", "arn:aws:sqs:eu-west-3:123456789012:atlas-dev-webhook-events"],
    ["a query", `${QUEUE}?Action=ReceiveMessage`],
  ])("refuses %s", (_case, queueUrl) => {
    expect(() => createSqsEventQueue({ queueUrl })).toThrow(InfraError);
  });

  it("calls the queue's region with a client it creates, and releases that client", async () => {
    const regions: string[] = [];
    vi.spyOn(SQSClient.prototype, "send").mockImplementation(async function (this: SQSClient) {
      regions.push(await this.config.region());
      return { $metadata: {} };
    });
    const destroy = vi.spyOn(SQSClient.prototype, "destroy");
    const queue = createSqsEventQueue({
      queueUrl: "https://sqs.eu-central-1.amazonaws.com/123456789012/atlas-dev-webhook-events",
    });

    await queue.receive({ maxMessages: 1, signal });
    queue.close();

    expect(regions).toEqual(["eu-central-1"]);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("leaves an injected client to its owner", () => {
    const { sqs, queue } = queueWith(undefined);

    queue.close();

    expect(sqs.destroy).not.toHaveBeenCalled();
  });
});

describe("SQS event queue receiving", () => {
  it("long-polls for the batch with every message attribute and the receive count", async () => {
    const { sqs, queue } = queueWith(() => ({ $metadata: {} }));

    await expect(queue.receive({ maxMessages: 5, signal })).resolves.toEqual([]);

    expect(sqs.sent).toEqual([
      {
        command: expect.any(ReceiveMessageCommand),
        abortSignal: signal,
      },
    ]);
    expect(sqs.sent[0]?.command.input).toEqual({
      QueueUrl: QUEUE,
      MaxNumberOfMessages: 5,
      WaitTimeSeconds: 20,
      MessageAttributeNames: ["All"],
      MessageSystemAttributeNames: ["ApproximateReceiveCount"],
    });
  });

  it("returns the raw SNS body with its string attributes", async () => {
    const { queue } = queueWith(() => ({
      $metadata: {},
      Messages: [
        {
          MessageId: "message-1",
          ReceiptHandle: "receipt-1",
          Body: '{"id":"event-1"}',
          Attributes: { ApproximateReceiveCount: "3" },
          MessageAttributes: {
            eventId: { DataType: "String", StringValue: "event-1" },
            eventType: { DataType: "String", StringValue: "payment.succeeded" },
            tenant: { DataType: "String.custom", StringValue: "atlas" },
            size: { DataType: "Number", StringValue: "2" },
            blob: { DataType: "Binary", BinaryValue: new Uint8Array([1]) },
          },
        },
      ],
    }));

    await expect(queue.receive({ maxMessages: 1, signal })).resolves.toEqual([
      {
        messageId: "message-1",
        receiptHandle: "receipt-1",
        receiveCount: 3,
        data: '{"id":"event-1"}',
        attributes: { eventId: "event-1", eventType: "payment.succeeded", tenant: "atlas" },
      },
    ]);
  });

  it("keeps a bodiless message for validation and skips one it could not acknowledge", async () => {
    const { queue } = queueWith(() => ({
      $metadata: {},
      Messages: [
        { MessageId: "message-1", ReceiptHandle: "receipt-1" },
        { MessageId: "message-2", Body: "{}" },
        { ReceiptHandle: "receipt-3", Body: "{}" },
      ],
    }));

    await expect(queue.receive({ maxMessages: 3, signal })).resolves.toEqual([
      {
        messageId: "message-1",
        receiptHandle: "receipt-1",
        receiveCount: undefined,
        data: "",
        attributes: {},
      },
    ]);
  });

  it.each([0, 11, 2.5])("refuses a batch of %d messages", async (maxMessages) => {
    const { sqs, queue } = queueWith(undefined);

    await expect(queue.receive({ maxMessages, signal })).rejects.toMatchObject({
      code: "invalid_argument",
    });
    expect(sqs.send).not.toHaveBeenCalled();
  });

  it("ends the long poll when the consumer aborts it", async () => {
    const controller = new AbortController();
    const { queue } = queueWith(
      () =>
        new Promise<object>((_resolve, reject) => {
          controller.signal.addEventListener("abort", () => reject(controller.signal.reason));
        }),
    );
    const receiving = queue.receive({ maxMessages: 1, signal: controller.signal });

    controller.abort(new Error("stopping"));

    await expect(receiving).rejects.toThrow("stopping");
  });
});

describe("SQS event queue acknowledgement", () => {
  it("reads the queue's visibility timeout", async () => {
    const { sqs, queue } = queueWith(() => ({
      $metadata: {},
      Attributes: { VisibilityTimeout: "60" },
    }));

    await expect(queue.visibilityTimeoutSeconds(signal)).resolves.toBe(60);
    expect(sqs.sent[0]?.abortSignal).toBe(signal);
    expect(sqs.sent[0]?.command.input).toEqual({
      QueueUrl: QUEUE,
      AttributeNames: ["VisibilityTimeout"],
    });
  });

  it.each([
    {},
    { VisibilityTimeout: "" },
    { VisibilityTimeout: "0" },
    { VisibilityTimeout: "43201" },
    { VisibilityTimeout: "-1" },
    { VisibilityTimeout: "1.5" },
  ])("refuses the visibility timeout %j", async (Attributes) => {
    const { queue } = queueWith(() => ({ $metadata: {}, Attributes }));

    await expect(queue.visibilityTimeoutSeconds(signal)).rejects.toMatchObject({
      code: "backend_unavailable",
    });
  });

  it("deletes a message by its receipt handle", async () => {
    const { sqs, queue } = queueWith(undefined);

    await queue.delete("receipt-1");

    expect(sqs.sent[0]?.command).toBeInstanceOf(DeleteMessageCommand);
    expect(sqs.sent[0]?.command.input).toEqual({ QueueUrl: QUEUE, ReceiptHandle: "receipt-1" });
  });

  it("extends a message's visibility", async () => {
    const { sqs, queue } = queueWith(undefined);

    await queue.extendVisibility("receipt-1", 60, signal);

    expect(sqs.sent[0]?.command).toBeInstanceOf(ChangeMessageVisibilityCommand);
    expect(sqs.sent[0]?.abortSignal).toBe(signal);
    expect(sqs.sent[0]?.command.input).toEqual({
      QueueUrl: QUEUE,
      ReceiptHandle: "receipt-1",
      VisibilityTimeout: 60,
    });
  });

  it("passes SQS failures to the consumer", async () => {
    const failure = Object.assign(new Error("Receipt handle expired"), {
      name: "ReceiptHandleIsInvalid",
    });
    const { queue } = queueWith(() => {
      throw failure;
    });

    await expect(queue.delete("receipt-1")).rejects.toBe(failure);
  });
});
