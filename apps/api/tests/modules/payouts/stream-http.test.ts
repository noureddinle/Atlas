import { type ClientRequest, get } from "node:http";
import { PayoutResponseSchema, PayoutStreamEventSchema, payoutsContract } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDocumentation } from "../../../src/documentation/index.js";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import type { PayoutStreamReadService } from "../../../src/modules/payouts/reads.js";
import { payoutsRoutes } from "../../../src/modules/payouts/routes.js";
import type { PayoutsService } from "../../../src/modules/payouts/service.js";
import { createPayoutStreamService } from "../../../src/modules/payouts/stream.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";
import { configureTestSse } from "../../support/sse.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const userId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const sessionId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const at = "2026-11-14T00:00:00.000Z";
const completed = PayoutResponseSchema.parse({
  payout: {
    id,
    merchantId: id,
    walletId: id,
    accountId: id,
    mode: "test",
    status: "paid",
    amountMinor: "9007199254740993",
    feeMinor: "0",
    currency: "MAD",
    paidAt: at,
    requestedAt: at,
    updatedAt: at,
  },
});
const requested = PayoutResponseSchema.parse({
  payout: { ...completed.payout, status: "requested", paidAt: null },
});
const context = {
  principal: { kind: "session", user: { id: userId }, session: { id: sessionId } },
  merchant: { merchantId: id, mode: "test", role: "owner" },
} as AuthContext;
const url = `/v1/merchants/${id}/test/payouts/${id}/stream`;
const headers = { authorization: "Bearer synthetic-session" };
const apps: ReturnType<typeof Fastify>[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setup() {
  const getSnapshot = vi.fn<PayoutStreamReadService["getSnapshot"]>().mockResolvedValue(completed);
  const stream = vi.fn<PayoutsService["stream"]>(createPayoutStreamService({ getSnapshot }).stream);
  const getPayout = vi.fn<PayoutsService["get"]>().mockResolvedValue(completed);
  const service: PayoutsService = {
    quote: vi.fn<PayoutsService["quote"]>(),
    request: vi.fn<PayoutsService["request"]>(),
    list: vi.fn<PayoutsService["list"]>(),
    get: getPayout,
    cancel: vi.fn<PayoutsService["cancel"]>(),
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
    if (route.method === "GET" && route.url === payoutsContract.stream.url) {
      streamConfig = route.config;
    }
  });
  app.addHook("preValidation", async (request, reply) => {
    request.auth = context;
    reply.header("Access-Control-Allow-Origin", "https://web.example.invalid");
    reply.header("X-Content-Type-Options", "nosniff");
  });
  await registerDocumentation(app);
  await app.register(payoutsRoutes, { service });
  await app.ready();
  return { app, getSnapshot, stream, getPayout, streamConfig };
}

function events(body: string) {
  return body
    .split("\n\n")
    .filter((block) => block.startsWith("event:"))
    .map((block) => {
      const data = block.split("\n").find((line) => line.startsWith("data: "));
      const event = PayoutStreamEventSchema.parse(JSON.parse(data?.slice(6) ?? ""));
      expect(block.split("\n")[0]).toBe(`event: ${event.type}`);
      return event;
    });
}

describe("registered payout SSE HTTP boundary", () => {
  it("registers merchant read access, no-store caching, and a dedicated stream rate-limit bucket", async () => {
    const { streamConfig } = await setup();
    expect(streamConfig).toMatchObject({
      ...payoutsContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "payouts:stream" },
    });
  });

  it("keeps payout retrieval as JSON", async () => {
    const { app, getPayout, stream } = await setup();
    const response = await app.inject({ url: url.replace(/\/stream$/, ""), headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toEqual(completed);
    expect(getPayout).toHaveBeenCalledWith(context, id);
    expect(stream).not.toHaveBeenCalled();
  });

  it("forwards the authenticated context and payout identifier through a validated SSE response", async () => {
    const { app, getSnapshot, stream } = await setup();
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-store, no-transform");
    expect(response.headers["access-control-allow-origin"]).toBe("https://web.example.invalid");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-length"]).toBeUndefined();
    expect(events(response.body)).toEqual([{ type: "payout.snapshot", data: completed }]);
    expect(stream).toHaveBeenCalledWith(context, id, expect.any(AbortSignal));
    expect(getSnapshot).toHaveBeenCalledWith(context, id, expect.any(AbortSignal));
  });

  it.each([
    ["unauthorized", 401],
    ["forbidden", 403],
    ["not_found", 404],
    ["service_unavailable", 503],
  ] as const)("preserves initial %s as a JSON response", async (code, status) => {
    const { app, getSnapshot } = await setup();
    getSnapshot.mockRejectedValue(new AppError(code, "Synthetic safe failure"));
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(status);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toHaveProperty("error.code", code);
    expect(response.body).not.toContain("event:");
  });

  it("rejects malformed payout identifiers before calling the service", async () => {
    const { app, stream } = await setup();
    const response = await app.inject({
      url: url.replace(`/payouts/${id}/`, "/payouts/invalid/"),
      headers,
    });
    expect(response.statusCode).toBe(400);
    expect(stream).not.toHaveBeenCalled();
  });

  it("sends the payout-specific safe failure if the source iterator throws", async () => {
    const { app, stream } = await setup();
    stream.mockImplementation(async () =>
      (async function* () {
        yield PayoutStreamEventSchema.parse({ type: "payout.snapshot", data: completed });
        throw new Error("Private provider diagnostic");
      })(),
    );
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(events(response.body)).toEqual([
      { type: "payout.snapshot", data: completed },
      { type: "payout.stream.error", data: { code: "stream_unavailable" } },
    ]);
    expect(response.body).not.toContain("Private provider diagnostic");
  });

  it("documents SSE success and JSON errors without changing the contract schema", async () => {
    const { app } = await setup();
    const schema = payoutsContract.stream.schema.response[200];
    expect(app.swagger()).toMatchObject({
      paths: {
        "/v1/merchants/{merchantId}/{mode}/payouts/{payoutId}/stream": {
          get: {
            responses: {
              200: { content: { "text/event-stream": { schema: { type: "string" } } } },
              401: { content: { "application/json": expect.any(Object) } },
              503: { content: { "application/json": expect.any(Object) } },
            },
          },
        },
      },
    });
    expect(payoutsContract.stream.schema.response[200]).toBe(schema);
    expect(schema.parse("wire frame")).toBe("wire frame");
  });

  it("closes active streams promptly when the production plugin shuts down", async () => {
    const { app, getSnapshot, stream } = await setup();
    getSnapshot.mockResolvedValue(requested);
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
      let stopped = false;
      const closing = app.close().then(() => {
        stopped = true;
      });
      try {
        await vi.waitFor(() => expect(stopped).toBe(true), { timeout: 1000 });
        expect(stream.mock.calls[0]?.[2].aborted).toBe(true);
        expect(getSnapshot).toHaveBeenCalledTimes(1);
      } finally {
        request?.destroy();
        await closing;
      }
    } finally {
      request?.destroy();
    }
  });

  it("cancels payout polling when an HTTP subscriber disconnects", async () => {
    const { app, getSnapshot, stream } = await setup();
    getSnapshot.mockResolvedValue(requested);
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    let request: ClientRequest | undefined;
    try {
      const frame = await new Promise<string>((resolve, reject) => {
        request = get(`${origin}${url}`, { headers }, (response) => {
          response.on("error", () => {});
          response.once("data", (chunk: Buffer) => resolve(chunk.toString("utf8")));
        });
        request.on("error", reject);
        request.setTimeout(2000, () => request?.destroy(new Error("Test SSE response timed out")));
      });
      expect(frame).toContain("payout.snapshot");
      const signal = stream.mock.calls[0]?.[2];
      expect(signal?.aborted).toBe(false);
      request?.destroy();
      await vi.waitFor(() => expect(signal?.aborted).toBe(true));
      expect(getSnapshot).toHaveBeenCalledTimes(1);
      expect(requested.payout.status).toBe("requested");
    } finally {
      request?.destroy();
    }
  });
});
