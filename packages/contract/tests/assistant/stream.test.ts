import { describe, expect, it } from "vitest";
import { assistantContract } from "../../src/assistant/routes.js";
import { AssistantJobStreamEventSchema } from "../../src/assistant/stream.js";
import { id, timestamp } from "../support/fixtures.js";

const queued = {
  id,
  merchantId: id,
  mode: "test",
  status: "queued",
  createdAt: timestamp,
  updatedAt: timestamp,
  startedAt: null,
  completedAt: null,
  result: null,
  failureCode: null,
};
const running = { ...queued, status: "running", startedAt: timestamp };
const succeeded = {
  ...running,
  status: "succeeded",
  completedAt: timestamp,
  result: { reply: "Synthetic answer", citations: [], actions: [] },
};

describe("assistant SSE contracts", () => {
  it.each([
    queued,
    running,
    succeeded,
    { ...queued, status: "failed", completedAt: timestamp, failureCode: "access_denied" },
  ])("accepts a coherent $status snapshot", (job) => {
    const event = { type: "assistant.job.snapshot", data: { job } };
    expect(AssistantJobStreamEventSchema.parse(event)).toEqual(event);
  });

  it.each([
    { type: "assistant.job.snapshot", data: { job: { ...queued, request_encrypted: "private" } } },
    { type: "assistant.job.snapshot", data: { job: { ...succeeded, result: null } } },
    { type: "assistant.job.snapshot", data: { job: queued }, leaseToken: "private" },
    { type: "assistant.stream.error", data: { code: "stream_unavailable", message: "private" } },
    { type: "assistant.stream.error", data: { code: "provider_diagnostic" } },
  ])("rejects private, incoherent or unsupported event data", (event) => {
    expect(AssistantJobStreamEventSchema.safeParse(event).success).toBe(false);
  });

  it.each(["access_denied", "stream_unavailable"])("accepts the safe stream error %s", (code) => {
    expect(
      AssistantJobStreamEventSchema.parse({
        type: "assistant.stream.error",
        data: { code },
      }),
    ).toEqual({ type: "assistant.stream.error", data: { code } });
  });

  it("declares authenticated SSE success without changing JSON error contracts", () => {
    const route = assistantContract.streamJob;
    expect(route.method).toBe("GET");
    expect(route.url).toBe(`${assistantContract.getJob.url}/events`);
    expect(route.schema.responseContentTypes).toEqual({ 200: "text/event-stream" });
    expect(route.schema.security).toEqual([{ sessionBearer: [] }, { sessionCookie: [] }]);
    expect(route.schema.headers.safeParse({}).success).toBe(false);
    expect(
      route.schema.response[401].parse({
        error: { code: "unauthorized", message: "Authentication failed." },
      }),
    ).toHaveProperty("error.code", "unauthorized");
  });
});
