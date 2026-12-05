import { type EventBusConfig, getEventBusConfig } from "@atlas/config";
import { createPubSubEventPublisher, type EventPublisher } from "@atlas/infra";

export async function createConfiguredEventPublisher(
  config: EventBusConfig | undefined = getEventBusConfig(),
): Promise<EventPublisher | undefined> {
  if (!config) return undefined;

  return createPubSubEventPublisher({ topic: config.EVENT_BUS_TOPIC });
}
