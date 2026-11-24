import { randomUUID } from "node:crypto";
import { ProcessChatRunPayloadSchema } from "@atlas/contract";
import { describe, expect, it } from "vitest";
import { processChatRunJob } from "../../src/jobs/chat/job.js";
import { parsePayload } from "../../src/queue/definition.js";

const scope = { version: 1 as const, merchantId: randomUUID() };
const chatRunId = randomUUID();

describe("chat queue payload boundary", () => {
  it("requires the current chat run identifier on its configured queue", () => {
    expect(processChatRunJob.name).toBe("process-assistant-job");
    const previous = { ...scope, assistantJobId: chatRunId };
    expect(() => parsePayload(processChatRunJob, previous)).toThrow();
    expect(ProcessChatRunPayloadSchema.safeParse(previous).success).toBe(false);
  });

  it("accepts new deliveries and rejects ambiguous or private payloads", () => {
    expect(parsePayload(processChatRunJob, { ...scope, chatRunId })).toEqual({
      ...scope,
      chatRunId,
    });
    for (const data of [
      { ...scope, chatRunId, assistantJobId: chatRunId },
      { ...scope, assistantJobId: chatRunId, message: "private" },
      { ...scope, assistantJobId: "invalid" },
    ]) {
      expect(() => parsePayload(processChatRunJob, data)).toThrow();
    }
  });
});
