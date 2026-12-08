import type { ClientRequest } from "node:http";
import { get } from "node:http";
import { ChatRunResponseSchema, ChatRunStreamEventSchema, chatContract } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDocumentation } from "../../../src/documentation/index.js";
import { type ChatService, chatRoutes } from "../../../src/modules/chat/index.js";
import type { ChatReadService } from "../../../src/modules/chat/reads.js";
import { createChatStreamService } from "../../../src/modules/chat/stream.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";
import { configureTestSse } from "../../support/sse.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-14T00:00:00.000Z";
const queued = ChatRunResponseSchema.parse({
  run: {
    id,
    merchantId: id,
    status: "queued",
    createdAt: at,
    updatedAt: at,
    startedAt: null,
    completedAt: null,
    result: null,
    failureCode: null,
  },
});
const completed = ChatRunResponseSchema.parse({
  run: {
    ...queued.run,
    status: "succeeded",
    startedAt: at,
    completedAt: at,
    result: { reply: "سلام\nSynthetic answer", citations: [], actions: [] },
  },
});
const url = `/v1/merchants/${id}/chat/runs/${id}/events`;
const headers = { authorization: "Bearer synthetic-session" };
const apps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setup() {
  const getRun = vi.fn<ChatReadService["getRun"]>().mockResolvedValue(completed);
  const streamRun = vi.fn<ChatService["streamRun"]>(
    createChatStreamService({
      async getRunStreamState(context, chatRunId) {
        return {
          snapshot: await getRun(context, chatRunId),
          progress: null,
        };
      },
    }).streamRun,
  );
  const service: ChatService = {
    chat: vi.fn<ChatService["chat"]>(),
    createVoiceToken: vi.fn<ChatService["createVoiceToken"]>(),
    executeTool: vi.fn<ChatService["executeTool"]>(),
    createRun: vi.fn<ChatService["createRun"]>(),
    getRun,
    streamRun,
    enableMoneyRule: vi.fn<ChatService["enableMoneyRule"]>(),
  };
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  configureTestSse(app);
  apps.push(app);
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  app.decorateRequest("auth", null);
  app.addHook("preValidation", async (_request, reply) => {
    reply.header("Access-Control-Allow-Origin", "https://web.example.invalid");
    reply.header("X-Content-Type-Options", "nosniff");
  });
  await registerDocumentation(app);
  await app.register(chatRoutes, { service });
  await app.ready();
  return { app, getRun, streamRun };
}

function parseEvents(body: string) {
  return body
    .split("\n\n")
    .filter((block) => block.startsWith("event:"))
    .map((block) => {
      const data = block
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .map((line) => line.slice(6))
        .join("\n");
      const event = ChatRunStreamEventSchema.parse(JSON.parse(data));
      expect(block.split("\n")[0]).toBe(`event: ${event.type}`);
      return event;
    });
}

describe("chat SSE HTTP boundary", () => {
  it("streams a validated final snapshot, preserves middleware headers, and closes", async () => {
    const { app, streamRun } = await setup();
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-store, no-transform");
    expect(response.headers["access-control-allow-origin"]).toBe("https://web.example.invalid");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-length"]).toBeUndefined();
    expect(parseEvents(response.body)).toEqual([{ type: "chat.run.snapshot", data: completed }]);
    expect(streamRun).toHaveBeenCalledWith(null, id, expect.any(AbortSignal));
  });

  it.each([
    ["unauthorized", 401],
    ["forbidden", 403],
    ["not_found", 404],
    ["service_unavailable", 503],
  ] as const)("keeps initial %s errors as JSON before SSE headers", async (code, status) => {
    const { app, getRun } = await setup();
    getRun.mockRejectedValue(new AppError(code, "Synthetic safe failure"));
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(status);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toHaveProperty("error.code", code);
    expect(response.body).not.toContain("event:");
  });

  it("rejects malformed identifiers before calling the handler", async () => {
    const { app, streamRun } = await setup();
    const response = await app.inject({
      url: url.replace(`/runs/${id}/`, "/runs/invalid/"),
      headers,
    });
    expect(response.statusCode).toBe(400);
    expect(streamRun).not.toHaveBeenCalled();
  });

  it("encodes an unexpected iterator failure as a safe SSE error after headers", async () => {
    const { app, streamRun } = await setup();
    streamRun.mockImplementation(async () =>
      (async function* () {
        yield ChatRunStreamEventSchema.parse({ type: "chat.run.snapshot", data: queued });
        throw new Error("synthetic-private-diagnostic");
      })(),
    );
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(parseEvents(response.body)).toEqual([
      { type: "chat.run.snapshot", data: queued },
      { type: "chat.stream.error", data: { code: "stream_unavailable" } },
    ]);
    expect(response.body).not.toContain("synthetic-private-diagnostic");
  });

  it("documents SSE success and JSON errors without mutating the Zod contract", async () => {
    const { app } = await setup();
    const schema = chatContract.streamRun.schema.response[200];
    expect(app.swagger()).toMatchObject({
      paths: {
        "/v1/merchants/{merchantId}/chat/runs/{chatRunId}/events": {
          get: {
            responses: {
              200: { content: { "text/event-stream": { schema: { type: "string" } } } },
              401: { content: { "application/json": expect.any(Object) } },
            },
          },
        },
        "/v1/merchants/{merchantId}/chat/runs/{chatRunId}": {
          get: {
            responses: {
              200: { content: { "application/json": expect.any(Object) } },
            },
          },
        },
      },
    });
    expect(chatContract.streamRun.schema.response[200]).toBe(schema);
    expect(schema.parse("wire frame")).toBe("wire frame");
  });

  it("closes active SSE connections promptly during application shutdown", async () => {
    const { app, getRun, streamRun } = await setup();
    getRun.mockResolvedValue(queued);
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    let request: ClientRequest | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        request = get(`${origin}${url}`, { headers }, (response) => {
          response.on("error", () => {});
          response.once("data", () => resolve());
        });
        request.on("error", reject);
      });
      let stopped = false;
      const closing = app.close().then(() => {
        stopped = true;
      });
      try {
        await vi.waitFor(() => expect(stopped).toBe(true), { timeout: 500 });
        expect(streamRun.mock.calls[0]?.[2].aborted).toBe(true);
      } finally {
        request?.destroy();
        await closing;
      }
    } finally {
      request?.destroy();
    }
  });

  it("cancels observation when a real HTTP client disconnects", async () => {
    const { app, getRun, streamRun } = await setup();
    getRun.mockResolvedValue(queued);
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    let request: ClientRequest | undefined;
    try {
      const firstFrame = await new Promise<string>((resolve, reject) => {
        request = get(`${origin}${url}`, { headers }, (response) => {
          response.on("error", () => {});
          response.once("data", (chunk: Buffer) => resolve(chunk.toString("utf8")));
        });
        request.on("error", reject);
      });
      expect(firstFrame).toContain("chat.run.snapshot");
      const signal = streamRun.mock.calls[0]?.[2];
      expect(signal?.aborted).toBe(false);
      request?.destroy();
      await vi.waitFor(() => expect(signal?.aborted).toBe(true));
      expect(getRun).toHaveBeenCalledTimes(1);
      expect(queued.run.status).toBe("queued");
    } finally {
      request?.destroy();
    }
  });
});
