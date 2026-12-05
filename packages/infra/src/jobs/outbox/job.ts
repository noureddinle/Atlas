import { JOB_NAMES, type JobPayload, JobPayloadSchemas } from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

/**
 * Webhook fan-out sweep. The webhooks service runs it every minute for events
 * the event bus has not delivered in time.
 */
export const publishOutboxJob = defineJob<JobPayload<typeof JOB_NAMES.publishOutbox>>({
  name: JOB_NAMES.publishOutbox,

  parse: (value) => JobPayloadSchemas[JOB_NAMES.publishOutbox].parse(value),

  queue: {
    retryLimit: 5,
    retryDelaySeconds: 5,
    retryBackoff: true,
    retryDelayMaxSeconds: 60,
    expireInSeconds: 60,
    retentionSeconds: 86_400,
    deleteAfterSeconds: 86_400,
    deadLetter: true,
  },
});

/**
 * Wakes the relay that publishes outbox events to the event bus. Sent after
 * every write that appends events.
 */
export const relayOutboxJob = defineJob<JobPayload<typeof JOB_NAMES.relayOutbox>>({
  name: JOB_NAMES.relayOutbox,

  parse: (value) => JobPayloadSchemas[JOB_NAMES.relayOutbox].parse(value),

  queue: {
    policy: "singleton",
    retryLimit: 5,
    retryDelaySeconds: 5,
    retryBackoff: true,
    retryDelayMaxSeconds: 60,
    expireInSeconds: 120,
    retentionSeconds: 86_400,
    deleteAfterSeconds: 3_600,
    deadLetter: true,
  },
});
