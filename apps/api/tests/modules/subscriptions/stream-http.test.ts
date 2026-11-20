import { type ClientRequest, get } from "node:http";
import { SubscriptionStreamEventSchema, subscriptionsContract } from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDocumentation } from "../../../src/documentation/index.js";
import type { SubscriptionStreamReadService } from "../../../src/modules/subscriptions/reads.js";
import { subscriptionsRoutes } from "../../../src/modules/subscriptions/routes.js";
import type { SubscriptionsService } from "../../../src/modules/subscriptions/service.js";
import { createSubscriptionStreamService } from "../../../src/modules/subscriptions/stream.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";
import { configureTestSse } from "../../support/sse.js";
import { context, id, pending } from "./stream-fixtures.js";

const url = `/v1/merchants/${id}/test/subscriptions/${id}/stream`;
const headers = { authorization: "Bearer synthetic-session" };
const apps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setup() {
  const getSnapshot = vi
    .fn<SubscriptionStreamReadService["getSnapshot"]>()
    .mockResolvedValue(pending);
  const stream = vi.fn<SubscriptionsService["stream"]>(async () =>
    (async function* () {
      yield SubscriptionStreamEventSchema.parse({ type: "subscription.snapshot", data: pending });
    })(),
  );
  const details = pending;
  const getSubscription = vi.fn<SubscriptionsService["get"]>().mockResolvedValue(details);
  const invoiceList = vi.fn<SubscriptionsService["invoices"]>().mockResolvedValue({
    items: [],
    nextCursor: null,
  });
  const service: SubscriptionsService = {
    create: vi.fn<SubscriptionsService["create"]>(),
    list: vi.fn<SubscriptionsService["list"]>(),
    get: getSubscription,
    invoices: invoiceList,
    update: vi.fn<SubscriptionsService["update"]>(),
    cancel: vi.fn<SubscriptionsService["cancel"]>(),
    setCancellation: vi.fn<SubscriptionsService["setCancellation"]>(),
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
    if (route.method === "GET" && route.url === subscriptionsContract.stream.url)
      streamConfig = route.config;
  });
  app.addHook("preValidation", async (request, reply) => {
    request.auth = context;
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Access-Control-Allow-Origin", "https://web.example.invalid");
  });
  await registerDocumentation(app);
  await app.register(subscriptionsRoutes, { service });
  await app.ready();
  return { app, stream, getSnapshot, getSubscription, details, streamConfig, invoiceList };
}

function events(body: string) {
  return body
    .split("\n\n")
    .filter((block) => block.startsWith("event:"))
    .map((block) => {
      const data = block.split("\n").find((line) => line.startsWith("data: "));
      const event = SubscriptionStreamEventSchema.parse(JSON.parse(data?.slice(6) ?? ""));
      expect(block.split("\n")[0]).toBe(`event: ${event.type}`);
      return event;
    });
}

describe("registered subscription SSE HTTP boundary", () => {
  it("registers subscription read access, no-store and its own rate-limit bucket", async () => {
    expect((await setup()).streamConfig).toMatchObject({
      ...subscriptionsContract.stream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "subscriptions:stream" },
    });
  });

  it("preserves the existing JSON subscription read", async () => {
    const { app, details, stream } = await setup();
    const response = await app.inject({ url: url.replace(/\/stream$/, ""), headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toEqual(details);
    expect(stream).not.toHaveBeenCalled();
  });

  it("sends typed subscription snapshots with existing security headers", async () => {
    const { app, stream } = await setup();
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-store, no-transform");
    expect(response.headers["x-accel-buffering"]).toBe("no");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["access-control-allow-origin"]).toBe("https://web.example.invalid");
    expect(response.headers["content-length"]).toBeUndefined();
    expect(events(response.body)).toEqual([{ type: "subscription.snapshot", data: pending }]);
    expect(response.body).not.toContain("billingDetails");
    expect(stream).toHaveBeenCalledWith(context, id, expect.any(AbortSignal));
  });

  it.each([
    ["unauthorized", 401],
    ["forbidden", 403],
    ["not_found", 404],
    ["service_unavailable", 503],
  ] as const)("keeps initial %s errors as JSON", async (code, status) => {
    const { app, stream } = await setup();
    stream.mockRejectedValue(new AppError(code, "Synthetic safe failure"));
    const response = await app.inject({ url, headers });
    expect(response.statusCode).toBe(status);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toHaveProperty("error.code", code);
    expect(response.body).not.toContain("event:");
  });

  it("validates subscription IDs before opening a stream", async () => {
    const { app, stream } = await setup();
    expect(
      (
        await app.inject({
          url: url.replace(`/subscriptions/${id}/`, "/subscriptions/invalid/"),
          headers,
        })
      ).statusCode,
    ).toBe(400);
    expect(stream).not.toHaveBeenCalled();
  });

  it("sends a safe fallback when the iterator throws", async () => {
    const { app, stream } = await setup();
    stream.mockImplementation(async () =>
      (async function* () {
        yield SubscriptionStreamEventSchema.parse({ type: "subscription.snapshot", data: pending });
        throw new Error("Private subscription diagnostic");
      })(),
    );
    const response = await app.inject({ url, headers });
    expect(events(response.body)).toEqual([
      { type: "subscription.snapshot", data: pending },
      { type: "subscription.stream.error", data: { code: "stream_unavailable" } },
    ]);
    expect(response.body).not.toContain("Private subscription diagnostic");
  });

  it("documents SSE success and JSON errors", async () => {
    const { app } = await setup();
    expect(app.swagger()).toMatchObject({
      paths: {
        "/v1/merchants/{merchantId}/{mode}/subscriptions/{subscriptionId}/stream": {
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

  it.each(["shutdown", "disconnect"])("cancels subscription observation on %s", async (reason) => {
    const { app, stream, getSnapshot } = await setup();
    stream.mockImplementation(createSubscriptionStreamService({ getSnapshot }).stream);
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
      expect(getSnapshot).toHaveBeenCalledTimes(1);
    } finally {
      request?.destroy();
    }
  });
});

it("serves the registered subscription invoice list through the delegated service", async () => {
  const { app, invoiceList } = await setup();
  const response = await app.inject({
    url: `${url.replace(/\/stream$/, "/invoices")}?limit=10`,
    headers,
  });
  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toContain("application/json");
  expect(response.json()).toEqual({ items: [], nextCursor: null });
  expect(invoiceList).toHaveBeenCalledExactlyOnceWith(context, id, { limit: "10" });
});
