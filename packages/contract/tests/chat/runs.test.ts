import { describe, expect, it } from "vitest";
import { CreateChatRunBodySchema } from "../../src/chat/requests.js";
import { ChatRunSchema } from "../../src/chat/responses.js";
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

describe("chat run contracts", () => {
  it.each([
    queued,
    running,
    succeeded,
    { ...queued, status: "failed", completedAt: at, failureCode: "access_denied" },
  ])("accepts a coherent $status run", (run) => {
    expect(ChatRunSchema.safeParse(run).success).toBe(true);
  });
  it.each([
    { ...running, startedAt: null },
    { ...queued, result: succeeded.result },
    { ...succeeded, result: null },
    { ...succeeded, failureCode: "internal_error" },
    { ...queued, status: "failed", completedAt: at, failureCode: null },
    { ...queued, request_encrypted: "private" },
  ])("rejects an inconsistent or private response", (run) => {
    expect(ChatRunSchema.safeParse(run).success).toBe(false);
  });
  it("accepts the current chat input without caller-supplied scope or tools", () => {
    expect(CreateChatRunBodySchema.parse({ message: "Prepare a summary", locale: "ary" })).toEqual({
      message: "Prepare a summary",
      locale: "ary",
    });
    expect(CreateChatRunBodySchema.safeParse({ message: "Hi", merchantId: id }).success).toBe(
      false,
    );
    expect(
      CreateChatRunBodySchema.safeParse({ message: "Hi", tools: ["move_money"] }).success,
    ).toBe(false);
  });
  it("keeps the queue payload to identifiers", () => {
    const schema = JobPayloadSchemas[JOB_NAMES.processChatRun];
    const payload = { version: 1, merchantId: id, mode: "test", chatRunId: id };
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
