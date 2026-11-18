import { describe, expect, it } from "vitest";
import { chatContract } from "../../src/chat/routes.js";
import { ChatRunStreamEventSchema } from "../../src/chat/stream.js";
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

describe("chat SSE contracts", () => {
  it.each([
    queued,
    running,
    succeeded,
    { ...queued, status: "failed", completedAt: timestamp, failureCode: "access_denied" },
  ])("accepts a coherent $status snapshot", (run) => {
    const event = { type: "chat.run.snapshot", data: { run } };
    expect(ChatRunStreamEventSchema.parse(event)).toEqual(event);
  });

  it.each([
    { type: "chat.run.snapshot", data: { run: { ...queued, request_encrypted: "private" } } },
    { type: "chat.run.snapshot", data: { run: { ...succeeded, result: null } } },
    { type: "chat.run.snapshot", data: { run: queued }, leaseToken: "private" },
    { type: "chat.stream.error", data: { code: "stream_unavailable", message: "private" } },
    { type: "chat.stream.error", data: { code: "provider_diagnostic" } },
  ])("rejects private, incoherent or unsupported event data", (event) => {
    expect(ChatRunStreamEventSchema.safeParse(event).success).toBe(false);
  });

  it.each(["access_denied", "stream_unavailable"])("accepts the safe stream error %s", (code) => {
    expect(
      ChatRunStreamEventSchema.parse({
        type: "chat.stream.error",
        data: { code },
      }),
    ).toEqual({ type: "chat.stream.error", data: { code } });
  });

  it("declares authenticated SSE success without changing JSON error contracts", () => {
    const route = chatContract.streamRun;
    expect(route.method).toBe("GET");
    expect(route.url).toBe(`${chatContract.getRun.url}/events`);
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
