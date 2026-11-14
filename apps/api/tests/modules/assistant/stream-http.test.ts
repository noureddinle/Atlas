import type { ClientRequest } from "node:http";
import { get } from "node:http";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import {
  AssistantJobResponseSchema,
  AssistantJobStreamEventSchema,
  assistantContract,
} from "@software/contract";
import { AppError } from "@software/shared";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDocumentation } from "../../../src/documentation/index.js";
import { type AssistantService, assistantRoutes } from "../../../src/modules/assistant/index.js";
import type { AssistantReadService } from "../../../src/modules/assistant/reads.js";
import { createAssistantStreamService } from "../../../src/modules/assistant/stream.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-14T00:00:00.000Z";
const queued = AssistantJobResponseSchema.parse({
  job: {
    id,
    merchantId: id,
    mode: "test",
    status: "queued",
    createdAt: at,
    updatedAt: at,
    startedAt: null,
    completedAt: null,
    result: null,
    failureCode: null,
  },
});
const completed = AssistantJobResponseSchema.parse({
  job: {
    ...queued.job,
    status: "succeeded",
    startedAt: at,
    completedAt: at,
    result: { reply: "سلام\nSynthetic answer", citations: [], actions: [] },
  },
});
const url = `/v1/merchants/${id}/test/assistant/jobs/${id}/events`;
const headers = { authorization: "Bearer synthetic-session" };
const apps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

// The real routes, service iterator, transport and OpenAPI transform run here.
// The authorized-reader port is stubbed; jobs.integration.test.ts checks actual identity isolation.
async function setup() {
  const getJob = vi.fn<AssistantReadService["getJob"]>().mockResolvedValue(completed);
  const streamJob = vi.fn<AssistantService["streamJob"]>(
    createAssistantStreamService({ getJob }).streamJob,
  );
  const service: AssistantService = {
    chat: vi.fn<AssistantService["chat"]>(),
    createVoiceToken: vi.fn<AssistantService["createVoiceToken"]>(),
    executeTool: vi.fn<AssistantService["executeTool"]>(),
    createJob: vi.fn<AssistantService["createJob"]>(),
    getJob,
    streamJob,
  };
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  apps.push(app);
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  app.decorateRequest("auth", null);
  app.addHook("preValidation", async (_request, reply) => {
    reply.header("Access-Control-Allow-Origin", "https://web.example.invalid");
    reply.header("X-Content-Type-Options", "nosniff");
  });
  await registerDocumentation(app);
  await app.register(assistantRoutes, { service });
  await app.ready();
  return { app, getJob, streamJob };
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
      const event = AssistantJobStreamEventSchema.parse(JSON.parse(data));
      expect(block.split("\n")[0]).toBe(`event: ${event.type}`);
      return event;
    });
}

describe("assistant SSE HTTP boundary", () => {
  it("streams a validated final snapshot, preserves middleware headers, and closes", async () => {
    const { app, streamJob } = await setup();
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-store, no-transform");
    expect(response.headers["access-control-allow-origin"]).toBe("https://web.example.invalid");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-length"]).toBeUndefined();
    expect(parseEvents(response.body)).toEqual([
      { type: "assistant.job.snapshot", data: completed },
    ]);
    expect(streamJob).toHaveBeenCalledWith(null, id, expect.any(AbortSignal));
  });

  it.each([
    ["unauthorized", 401],
    ["forbidden", 403],
    ["not_found", 404],
    ["service_unavailable", 503],
  ] as const)("keeps initial %s errors as JSON before SSE headers", async (code, status) => {
    const { app, getJob } = await setup();
    getJob.mockRejectedValue(new AppError(code, "Synthetic safe failure"));
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(status);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toHaveProperty("error.code", code);
    expect(response.body).not.toContain("event:");
  });

  it("rejects malformed identifiers before calling the handler", async () => {
    const { app, streamJob } = await setup();
    const response = await app.inject({
      url: url.replace(`/jobs/${id}/`, "/jobs/invalid/"),
      headers,
    });
    expect(response.statusCode).toBe(400);
    expect(streamJob).not.toHaveBeenCalled();
  });

  it("encodes an unexpected iterator failure as a safe SSE error after headers", async () => {
    const { app, streamJob } = await setup();
    streamJob.mockImplementation(async () =>
      (async function* () {
        yield AssistantJobStreamEventSchema.parse({ type: "assistant.job.snapshot", data: queued });
        throw new Error("synthetic-private-diagnostic");
      })(),
    );
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(parseEvents(response.body)).toEqual([
      { type: "assistant.job.snapshot", data: queued },
      { type: "assistant.stream.error", data: { code: "stream_unavailable" } },
    ]);
    expect(response.body).not.toContain("synthetic-private-diagnostic");
  });

  it("documents SSE success and JSON errors without mutating the Zod contract", async () => {
    const { app } = await setup();
    const schema = assistantContract.streamJob.schema.response[200];
    expect(app.swagger()).toMatchObject({
      paths: {
        "/v1/merchants/{merchantId}/{mode}/assistant/jobs/{assistantJobId}/events": {
          get: {
            responses: {
              200: { content: { "text/event-stream": { schema: { type: "string" } } } },
              401: { content: { "application/json": expect.any(Object) } },
            },
          },
        },
        "/v1/merchants/{merchantId}/{mode}/assistant/jobs/{assistantJobId}": {
          get: {
            responses: {
              200: { content: { "application/json": expect.any(Object) } },
            },
          },
        },
      },
    });
    expect(assistantContract.streamJob.schema.response[200]).toBe(schema);
    expect(schema.parse("wire frame")).toBe("wire frame");
  });

  it("closes active SSE connections promptly during application shutdown", async () => {
    const { app, getJob, streamJob } = await setup();
    getJob.mockResolvedValue(queued);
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
        expect(streamJob.mock.calls[0]?.[2].aborted).toBe(true);
      } finally {
        request?.destroy();
        await closing;
      }
    } finally {
      request?.destroy();
    }
  });

  it("cancels observation when a real HTTP client disconnects", async () => {
    const { app, getJob, streamJob } = await setup();
    getJob.mockResolvedValue(queued);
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
      expect(firstFrame).toContain("assistant.job.snapshot");
      const signal = streamJob.mock.calls[0]?.[2];
      expect(signal?.aborted).toBe(false);
      request?.destroy();
      await vi.waitFor(() => expect(signal?.aborted).toBe(true));
      expect(getJob).toHaveBeenCalledTimes(1);
      expect(queued.job.status).toBe("queued");
    } finally {
      request?.destroy();
    }
  });
});
