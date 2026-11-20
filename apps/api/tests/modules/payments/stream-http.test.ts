import { type ClientRequest, get } from "node:http";
import { PaymentResponseSchema, PaymentStreamEventSchema, paymentsContract } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDocumentation } from "../../../src/documentation/index.js";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import type { PaymentStreamReadService } from "../../../src/modules/payments/reads.js";
import { paymentsRoutes } from "../../../src/modules/payments/routes.js";
import type { PaymentsService } from "../../../src/modules/payments/service.js";
import { createPaymentStreamService } from "../../../src/modules/payments/stream.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";
import { configureTestSse } from "../../support/sse.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const userId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000002";
const sessionId = "aaaaaaaa-aaaa-4aaa-8aaa-000000000003";
const at = "2026-11-14T00:00:00.000Z";
const completed = PaymentResponseSchema.parse({
  payment: {
    id,
    merchantId: id,
    walletId: id,
    paymentLinkId: null,
    mode: "test",
    status: "succeeded",
    amountMinor: "9007199254740993",
    amountRefundedMinor: "0",
    currency: "MAD",
    orderRef: "synthetic-order",
    failureCode: null,
    succeededAt: at,
    createdAt: at,
    updatedAt: at,
    version: 2,
  },
});
const pending = PaymentResponseSchema.parse({
  payment: { ...completed.payment, status: "pending", succeededAt: null, version: 1 },
});
const context = {
  principal: { kind: "session", user: { id: userId }, session: { id: sessionId } },
  merchant: { merchantId: id, mode: "test", role: "owner" },
} as AuthContext;
const url = `/v1/merchants/${id}/test/payments/${id}/stream`;
const headers = { authorization: "Bearer synthetic-session" };
const apps: ReturnType<typeof Fastify>[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setup() {
  const getSnapshot = vi.fn<PaymentStreamReadService["getSnapshot"]>().mockResolvedValue(completed);
  const stream = vi.fn<PaymentsService["stream"]>(
    createPaymentStreamService({ getSnapshot }).stream,
  );
  const history = vi
    .fn<PaymentsService["events"]>()
    .mockResolvedValue({ items: [], nextCursor: null });
  const service: PaymentsService = {
    create: vi.fn<PaymentsService["create"]>(),
    list: vi.fn<PaymentsService["list"]>(),
    get: vi.fn<PaymentsService["get"]>(),
    events: history,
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
    if (route.method === "GET" && route.url === paymentsContract.stream.url) {
      streamConfig = route.config;
    }
  });
  app.addHook("preValidation", async (request, reply) => {
    request.auth = context;
    reply.header("Access-Control-Allow-Origin", "https://web.example.invalid");
    reply.header("X-Content-Type-Options", "nosniff");
  });
  await registerDocumentation(app);
  await app.register(paymentsRoutes, { service });
  await app.ready();
  return { app, getSnapshot, stream, history, streamConfig };
}

function events(body: string) {
  return body
    .split("\n\n")
    .filter((block) => block.startsWith("event:"))
    .map((block) => {
      const data = block.split("\n").find((line) => line.startsWith("data: "));
      const event = PaymentStreamEventSchema.parse(JSON.parse(data?.slice(6) ?? ""));
      expect(block.split("\n")[0]).toBe(`event: ${event.type}`);
      return event;
    });
}

describe("registered payment SSE HTTP boundary", () => {
  it("registers merchant read access, no-store caching, and a dedicated stream rate-limit bucket", async () => {
    const { streamConfig } = await setup();
    expect(streamConfig).toMatchObject({
      ...paymentsContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "payments:stream" },
    });
  });

  it("continues serving paginated event history as JSON", async () => {
    const { app, history, stream } = await setup();
    const response = await app.inject({
      url: url.replace(/\/stream$/, "/events?limit=10"),
      headers,
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toEqual({ items: [], nextCursor: null });
    expect(history).toHaveBeenCalledWith(context, id, { limit: "10" });
    expect(stream).not.toHaveBeenCalled();
  });

  it("forwards the authenticated context and payment identifier through a validated SSE response", async () => {
    const { app, getSnapshot, stream } = await setup();
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-store, no-transform");
    expect(response.headers["access-control-allow-origin"]).toBe("https://web.example.invalid");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-length"]).toBeUndefined();
    expect(events(response.body)).toEqual([{ type: "payment.snapshot", data: completed }]);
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

  it("rejects malformed payment identifiers before calling the service", async () => {
    const { app, stream } = await setup();
    const response = await app.inject({
      url: url.replace(`/payments/${id}/`, "/payments/invalid/"),
      headers,
    });
    expect(response.statusCode).toBe(400);
    expect(stream).not.toHaveBeenCalled();
  });

  it("sends the payment-specific safe failure if the source iterator throws", async () => {
    const { app, stream } = await setup();
    stream.mockImplementation(async () =>
      (async function* () {
        yield PaymentStreamEventSchema.parse({ type: "payment.snapshot", data: completed });
        throw new Error("Private provider diagnostic");
      })(),
    );
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(events(response.body)).toEqual([
      { type: "payment.snapshot", data: completed },
      { type: "payment.stream.error", data: { code: "stream_unavailable" } },
    ]);
    expect(response.body).not.toContain("Private provider diagnostic");
  });

  it("documents SSE success and JSON errors without changing the contract schema", async () => {
    const { app } = await setup();
    const schema = paymentsContract.stream.schema.response[200];
    expect(app.swagger()).toMatchObject({
      paths: {
        "/v1/merchants/{merchantId}/{mode}/payments/{paymentId}/stream": {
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
    expect(paymentsContract.stream.schema.response[200]).toBe(schema);
    expect(schema.parse("wire frame")).toBe("wire frame");
  });

  it("closes active streams promptly when the production plugin shuts down", async () => {
    const { app, getSnapshot, stream } = await setup();
    getSnapshot.mockResolvedValue(pending);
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

  it("cancels payment polling when an HTTP subscriber disconnects", async () => {
    const { app, getSnapshot, stream } = await setup();
    getSnapshot.mockResolvedValue(pending);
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
      expect(frame).toContain("payment.snapshot");
      const signal = stream.mock.calls[0]?.[2];
      expect(signal?.aborted).toBe(false);
      request?.destroy();
      await vi.waitFor(() => expect(signal?.aborted).toBe(true));
      expect(getSnapshot).toHaveBeenCalledTimes(1);
      expect(pending.payment.status).toBe("pending");
    } finally {
      request?.destroy();
    }
  });
});
