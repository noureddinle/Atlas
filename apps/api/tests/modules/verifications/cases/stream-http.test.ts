import { type ClientRequest, get } from "node:http";
import { VerificationCaseStreamEventSchema, verificationCasesContract } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDocumentation } from "../../../../src/documentation/index.js";
import { verificationCasesRoutes } from "../../../../src/modules/verifications/cases/routes.js";
import type { VerificationCasesService } from "../../../../src/modules/verifications/cases/service.js";
import { createVerificationCaseStreamService } from "../../../../src/modules/verifications/cases/stream.js";
import { apiErrorHandler, configureValidation } from "../../../../src/plugins/index.js";
import { configureTestSse } from "../../../support/sse.js";
import { completed, context, id, merchantId, pending } from "./stream-fixtures.js";

const url = `/v1/merchants/${merchantId}/verifications/cases/${id}/stream`;
const headers = { authorization: "Bearer synthetic-session" };
const apps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setup() {
  const getCase = vi.fn<VerificationCasesService["get"]>().mockResolvedValue(completed);
  const stream = vi.fn<VerificationCasesService["stream"]>(
    createVerificationCaseStreamService({ get: getCase }).stream,
  );
  const service: VerificationCasesService = {
    start: vi.fn<VerificationCasesService["start"]>(),
    get: getCase,
    kyb: vi.fn<VerificationCasesService["kyb"]>(),
    resubmit: vi.fn<VerificationCasesService["resubmit"]>(),
    receiveWebhook: vi.fn<VerificationCasesService["receiveWebhook"]>(),
    stream,
  };
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  configureTestSse(app);
  apps.push(app);
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  app.decorateRequest("auth", null);
  let streamConfig: unknown;
  app.addHook("onRoute", (route) => {
    if (route.method === "GET" && route.url === verificationCasesContract.stream.url)
      streamConfig = route.config;
  });
  app.addHook("preValidation", async (request, reply) => {
    request.auth = context;
    reply.header("Access-Control-Allow-Origin", "https://web.example.invalid");
    reply.header("X-Content-Type-Options", "nosniff");
  });
  await registerDocumentation(app);
  await app.register(verificationCasesRoutes, { service });
  await app.ready();
  return { app, getCase, stream, streamConfig };
}

function events(body: string) {
  return body
    .split("\n\n")
    .filter((block) => block.startsWith("event:"))
    .map((block) => {
      const data = block.split("\n").find((line) => line.startsWith("data: "));
      const event = VerificationCaseStreamEventSchema.parse(JSON.parse(data?.slice(6) ?? ""));
      expect(block.split("\n")[0]).toBe(`event: ${event.type}`);
      return event;
    });
}

describe("registered verification SSE HTTP boundary", () => {
  it("registers owner/admin access, no-store and the stream rate-limit bucket", async () => {
    expect((await setup()).streamConfig).toMatchObject({
      ...verificationCasesContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "verifications:stream" },
    });
  });

  it("preserves JSON retrieval", async () => {
    const { app, stream } = await setup();
    const response = await app.inject({ url: url.replace(/\/stream$/, ""), headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toEqual(completed);
    expect(stream).not.toHaveBeenCalled();
  });

  it("sends typed SSE with the authenticated context and existing security headers", async () => {
    const { app, stream, getCase } = await setup();
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-store, no-transform");
    expect(response.headers["x-accel-buffering"]).toBe("no");
    expect(response.headers["access-control-allow-origin"]).toBe("https://web.example.invalid");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-length"]).toBeUndefined();
    expect(events(response.body)).toEqual([
      { type: "verification.case.snapshot", data: completed },
    ]);
    expect(stream).toHaveBeenCalledWith(context, id, expect.any(AbortSignal));
    expect(getCase).toHaveBeenCalledWith(context, id);
  });

  it.each([
    ["unauthorized", 401],
    ["forbidden", 403],
    ["not_found", 404],
    ["service_unavailable", 503],
  ] as const)("preserves initial %s as JSON", async (code, status) => {
    const { app, getCase } = await setup();
    getCase.mockRejectedValue(new AppError(code, "Synthetic safe failure"));
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(status);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toHaveProperty("error.code", code);
    expect(response.body).not.toContain("event:");
  });

  it("rejects malformed case identifiers before calling the service", async () => {
    const { app, stream } = await setup();
    expect(
      (await app.inject({ url: url.replace(`/cases/${id}/`, "/cases/invalid/"), headers }))
        .statusCode,
    ).toBe(400);
    expect(stream).not.toHaveBeenCalled();
  });

  it("uses a safe fallback if the source iterator throws after starting", async () => {
    const { app, stream } = await setup();
    stream.mockImplementation(async () =>
      (async function* () {
        yield VerificationCaseStreamEventSchema.parse({
          type: "verification.case.snapshot",
          data: completed,
        });
        throw new Error("Private provider diagnostic");
      })(),
    );
    const response = await app.inject({ url, headers });
    expect(events(response.body)).toEqual([
      { type: "verification.case.snapshot", data: completed },
      { type: "verification.case.stream.error", data: { code: "stream_unavailable" } },
    ]);
    expect(response.body).not.toContain("Private provider diagnostic");
  });

  it("documents SSE success and JSON errors", async () => {
    const { app } = await setup();
    expect(app.swagger()).toMatchObject({
      paths: {
        "/v1/merchants/{merchantId}/verifications/cases/{verificationId}/stream": {
          get: {
            responses: {
              200: { content: { "text/event-stream": { schema: { type: "string" } } } },
              401: { content: { "application/json": expect.any(Object) } },
            },
          },
        },
      },
    });
  });

  it.each(["shutdown", "disconnect"])("cancels active subscriptions on %s", async (reason) => {
    const { app, getCase, stream } = await setup();
    getCase.mockResolvedValue(pending);
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    let request: ClientRequest | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        request = get(`${origin}${url}`, { headers }, (response) => {
          response.on("error", () => {});
          response.once("data", () => resolve());
        });
        request.on("error", reject);
        request.setTimeout(2000, () => request?.destroy(new Error("Test SSE response timed out")));
      });
      if (reason === "shutdown") await app.close();
      else request?.destroy();
      await vi.waitFor(() => expect(stream.mock.calls[0]?.[2].aborted).toBe(true));
      expect(getCase).toHaveBeenCalledTimes(1);
    } finally {
      request?.destroy();
    }
  });
});
