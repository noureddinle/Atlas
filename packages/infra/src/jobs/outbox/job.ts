import { type PublishOutboxPayload, PublishOutboxPayloadSchema } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

export const publishOutboxJob = defineJob<PublishOutboxPayload>({
  name: "publish-outbox",
  parse: (value) => PublishOutboxPayloadSchema.parse(value),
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
