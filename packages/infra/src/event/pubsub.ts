import type { EventBusMessage } from "@atlas/contract";
import { assertArgument } from "../shared/errors.js";
import type { EventPublisher } from "./types.js";

export interface PubSubEventPublisherOptions {
  topic: string;
}

export async function createPubSubEventPublisher(
  options: PubSubEventPublisherOptions,
): Promise<EventPublisher> {
  const projectId = /^projects\/([^/]+)\/topics\/[^/]+$/.exec(options.topic)?.[1];
  assertArgument(projectId !== undefined, "topic must be projects/{project}/topics/{topic}");

  const { PubSub } = await import("@google-cloud/pubsub");
  const client = new PubSub({ projectId });
  const topic = client.topic(options.topic);

  return {
    async publish(message: EventBusMessage) {
      await topic.publishMessage({
        data: Buffer.from(message.data, "utf8"),
        attributes: message.attributes,
      });
    },
    async close() {
      try {
        await topic.flush();
      } finally {
        await client.close();
      }
    },
  };
}
