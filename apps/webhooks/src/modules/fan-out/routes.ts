import type { FastifyPluginAsync } from "fastify";
import { decodePushEnvelope } from "./envelope.js";
import type { EventFanOutService } from "./service.js";
import type { PushAuthenticator } from "./types.js";

export interface FanOutRoutesOptions {
  authenticator: PushAuthenticator;
  service: Pick<EventFanOutService, "fanOut">;
}

// Pub/Sub acks 102, 200, 201, 202 and 204. Any other status is a nack: the
// message is retried with backoff and, after the subscription's maximum
// delivery attempts, moved to the dead-letter topic.
export const fanOutRoutes: FastifyPluginAsync<FanOutRoutesOptions> = async (
  app,
  { authenticator, service },
) => {
  app.post("/pubsub/events", { bodyLimit: 256 * 1024 }, async (request, reply) => {
    if (!(await authenticator.authenticate(request.headers.authorization))) {
      return reply.code(401).send();
    }

    const pushed = decodePushEnvelope(request.body);

    if (!pushed) {
      // Retrying cannot fix it: let it reach the dead-letter topic for inspection.
      request.log.warn("Rejected a malformed event bus message");
      return reply.code(400).send();
    }

    const log = request.log.child({
      eventId: pushed.event.id,
      messageId: pushed.messageId,
      deliveryAttempt: pushed.deliveryAttempt,
    });
    const outcome = await service.fanOut(pushed.event);

    if (outcome.status === "unknown_event") {
      // Not in this database's outbox, e.g. another environment's topic.
      log.warn("Rejected an event bus message for an unknown event");
      return reply.code(404).send();
    }

    if (outcome.status === "published") {
      log.info({ deliveriesCreated: outcome.deliveriesCreated.toString() }, "Event fanned out");
    }

    return reply.code(204).send();
  });
};
