import { describe, expect, it } from "vitest";
import { CreateAssistantJobBodySchema } from "../../src/assistant/requests.js";
import { AssistantJobSchema } from "../../src/assistant/responses.js";
import { JOB_NAMES } from "../../src/jobs/names.js";
import { JobPayloadSchemas } from "../../src/jobs/payloads.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-13T10:00:00.000Z";
const queued = {
  id,
  merchantId: id,
  mode: "test",
  status: "queued",
  startedAt: null,
  completedAt: null,
  result: null,
  failureCode: null,
  createdAt: at,
  updatedAt: at,
};
const running = { ...queued, status: "running", startedAt: at };
const succeeded = {
  ...running,
  status: "succeeded",
  completedAt: at,
  result: { reply: "Completed", citations: [], actions: [] },
};

describe("assistant job contracts", () => {
  it.each([
    queued,
    running,
    succeeded,
    { ...queued, status: "failed", completedAt: at, failureCode: "access_denied" },
  ])("accepts a coherent $status job", (job) => {
    expect(AssistantJobSchema.safeParse(job).success).toBe(true);
  });
  it.each([
    { ...running, startedAt: null },
    { ...queued, result: succeeded.result },
    { ...succeeded, result: null },
    { ...succeeded, failureCode: "internal_error" },
    { ...queued, status: "failed", completedAt: at, failureCode: null },
    { ...queued, request_encrypted: "private" },
  ])("rejects an inconsistent or private response", (job) => {
    expect(AssistantJobSchema.safeParse(job).success).toBe(false);
  });
  it("accepts the current chat input without caller-supplied scope or tools", () => {
    expect(
      CreateAssistantJobBodySchema.parse({ message: "Prepare a summary", locale: "ary" }),
    ).toEqual({ message: "Prepare a summary", locale: "ary" });
    expect(CreateAssistantJobBodySchema.safeParse({ message: "Hi", merchantId: id }).success).toBe(
      false,
    );
    expect(
      CreateAssistantJobBodySchema.safeParse({ message: "Hi", tools: ["move_money"] }).success,
    ).toBe(false);
  });
  it("keeps the queue payload to identifiers", () => {
    const schema = JobPayloadSchemas[JOB_NAMES.processAssistantJob];
    const payload = { version: 1, merchantId: id, mode: "test", assistantJobId: id };
    expect(schema.parse(payload)).toEqual(payload);
    for (const extra of [
      { message: "private" },
      { toolToken: "secret" },
      { result: succeeded.result },
    ]) {
      expect(schema.safeParse({ ...payload, ...extra }).success).toBe(false);
    }
  });
});
