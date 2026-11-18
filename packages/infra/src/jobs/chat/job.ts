import type { JobPayload } from "@software/contract";
import { JOB_NAMES, ProcessChatRunPayloadSchema } from "@software/contract";
import { defineJob } from "../../queue/definition.js";

// Old deliveries retain their stored payload. Accept that shape only at the
// queue boundary; producers and public contracts use chatRunId exclusively.
const legacyPayloadSchema = ProcessChatRunPayloadSchema.omit({ chatRunId: true }).extend({
  assistantJobId: ProcessChatRunPayloadSchema.shape.chatRunId,
});

export const processChatRunJob = defineJob<JobPayload<typeof JOB_NAMES.processChatRun>>({
  name: JOB_NAMES.processChatRun,

  parse(value) {
    const current = ProcessChatRunPayloadSchema.safeParse(value);
    if (current.success) return current.data;
    const { assistantJobId, ...scope } = legacyPayloadSchema.parse(value);
    return { ...scope, chatRunId: assistantJobId };
  },

  queue: {
    policy: "exclusive",
    retryLimit: 2,
    retryDelaySeconds: 10,
    retryBackoff: true,
    retryDelayMaxSeconds: 60,
    expireInSeconds: 300,
    retentionSeconds: 86_400,
    deleteAfterSeconds: 86_400,
    deadLetter: true,
  },
});
