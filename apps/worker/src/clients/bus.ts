import { type EventBusConfig, getEventBusConfig } from "@atlas/config";
import { createSnsEventPublisher, type EventPublisher } from "@atlas/infra";

export function createConfiguredEventPublisher(
  config: EventBusConfig | undefined = getEventBusConfig(),
): EventPublisher | undefined {
  if (!config) return undefined;

  return createSnsEventPublisher({ topicArn: config.EVENT_BUS_TOPIC });
}
