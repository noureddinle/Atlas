import { type ClientRequest, get } from "node:http";
import { Writable } from "node:stream";
import {
  checkoutContract,
  PublicCheckoutSessionResponseSchema,
  PublicCheckoutStreamEventSchema,
} from "@atlas/contract";
import { AppError } from "@atlas/shared";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerDocumentation } from "../../../src/documentation/index.js";
import type { AuthContext } from "../../../src/modules/auth/identity/index.js";
import type { CheckoutPublicService } from "../../../src/modules/checkout/public.js";
import { checkoutRoutes } from "../../../src/modules/checkout/routes.js";
import type { CheckoutService } from "../../../src/modules/checkout/service.js";
import { createCheckoutStreamService } from "../../../src/modules/checkout/stream.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";
import { configureTestSse } from "../../support/sse.js";

const token = `checkout_${"x".repeat(43)}`;
const id = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const at = "2026-11-14T00:00:00.000Z";
const completed = PublicCheckoutSessionResponseSchema.parse({
  checkoutSession: {
    status: "complete",
    merchantDisplayName: "Synthetic Shop",
    amountMinor: "9007199254740993",
    currency: "MAD",
    locale: "fr",
    lineItems: [],
    expiresAt: "2099-01-01T00:00:00.000Z",
    completedAt: at,
  },
});
const redirected = PublicCheckoutSessionResponseSchema.parse({
  checkoutSession: { ...completed.checkoutSession, status: "redirected", completedAt: null },
});
const context: AuthContext = {
  principal: { kind: "checkout_token", checkoutSessionId: id, mode: "test" },
};
const url = `/v1/public/checkout/${token}/stream`;
const apps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function setup() {
  const publicGet = vi.fn<CheckoutPublicService["publicGet"]>().mockResolvedValue(completed);
  const reads = {
    publicGet,
    async getSnapshot(auth: AuthContext | null, value: string, signal: AbortSignal) {
      return {
        snapshot: await publicGet(auth, value, signal),
        target: {
          resource: "checkout_session" as const,
          merchantId: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
          mode: "test" as const,
          resourceId: id,
        },
      };
    },
  };
  const publicStream = vi.fn<CheckoutService["publicStream"]>(
    createCheckoutStreamService(reads).publicStream,
  );
  const service: CheckoutService = {
    authenticate: vi.fn<CheckoutService["authenticate"]>(),
    publicGet,
    publicStream,
    create: vi.fn<CheckoutService["create"]>(),
    list: vi.fn<CheckoutService["list"]>(),
    get: vi.fn<CheckoutService["get"]>(),
    expire: vi.fn<CheckoutService["expire"]>(),
    pay: vi.fn<CheckoutService["pay"]>(),
    openPaymentLink: vi.fn<CheckoutService["openPaymentLink"]>(),
    createOrigin: vi.fn<CheckoutService["createOrigin"]>(),
    listOrigins: vi.fn<CheckoutService["listOrigins"]>(),
    getOrigin: vi.fn<CheckoutService["getOrigin"]>(),
    updateOrigin: vi.fn<CheckoutService["updateOrigin"]>(),
  };
  const logs: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, callback) {
      logs.push(chunk.toString());
      callback();
    },
  });
  const app = Fastify({
    logger: { level: "info", stream: destination },
  }).withTypeProvider<ZodTypeProvider>();
  configureTestSse(app);
  apps.push(app);
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  app.decorateRequest("auth", null);
  let streamConfig: unknown;
  app.addHook("onRoute", (route) => {
    if (route.method === "GET" && route.url === checkoutContract.publicStream.url)
      streamConfig = route.config;
  });
  app.addHook("preValidation", async (request, reply) => {
    request.auth = context;
    reply.header("Access-Control-Allow-Origin", "https://web.example.invalid");
    reply.header("X-Content-Type-Options", "nosniff");
  });
  await registerDocumentation(app);
  await app.register(checkoutRoutes, { service });
  await app.ready();
  return { app, publicGet, publicStream, logs, streamConfig };
}

function events(body: string) {
  return body
    .split("\n\n")
    .filter((block) => block.startsWith("event:"))
    .map((block) => {
      const data = block.split("\n").find((line) => line.startsWith("data: "));
      const event = PublicCheckoutStreamEventSchema.parse(JSON.parse(data?.slice(6) ?? ""));
      expect(block.split("\n")[0]).toBe(`event: ${event.type}`);
      return event;
    });
}

describe("registered public checkout SSE HTTP boundary", () => {
  it("registers checkout-token access, no-store caching and a dedicated stream rate-limit bucket", async () => {
    const { streamConfig } = await setup();
    expect(streamConfig).toMatchObject({
      ...checkoutContract.publicStream.config,
      cacheControl: "no-store",
      rateLimit: { bucket: "checkout:stream" },
    });
  });

  it("keeps the checkout token out of request logs on success and failure", async () => {
    const { app, publicGet, logs } = await setup();
    expect((await app.inject({ url })).statusCode).toBe(200);
    publicGet.mockRejectedValueOnce(new Error(`Private SQL diagnostic ${token}`));
    expect((await app.inject({ url })).statusCode).toBe(500);
    expect(logs.join("")).toContain(checkoutContract.publicStream.url);
    expect(logs.join("")).not.toContain(token);
    expect(logs.join("")).not.toContain("Private SQL diagnostic");
  });

  it("continues serving the public JSON checkout view", async () => {
    const { app, publicGet, publicStream } = await setup();
    const response = await app.inject({ url: url.replace(/\/stream$/, "") });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.json()).toEqual(completed);
    expect(publicGet).toHaveBeenCalledWith(context, token);
    expect(publicStream).not.toHaveBeenCalled();
  });

  it("forwards the token-bound context and returns only the public snapshot with protective headers", async () => {
    const { app, publicGet, publicStream } = await setup();
    const response = await app.inject({ url });
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("text/event-stream; charset=utf-8");
    expect(response.headers["cache-control"]).toBe("no-store, no-transform");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.headers["access-control-allow-origin"]).toBe("https://web.example.invalid");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-length"]).toBeUndefined();
    expect(events(response.body)).toEqual([{ type: "checkout.snapshot", data: completed }]);
    expect(publicStream).toHaveBeenCalledWith(context, token, expect.any(AbortSignal));
    expect(publicGet).toHaveBeenCalledWith(context, token, expect.any(AbortSignal));
    expect(response.body).not.toContain(token);
    expect(response.body).not.toContain(id);
  });

  it.each([
    ["unauthorized", 401],
    ["service_unavailable", 503],
  ] as const)(
    "retains protective headers when an initial %s error is returned as JSON",
    async (code, status) => {
      const { app, publicGet } = await setup();
      publicGet.mockRejectedValue(new AppError(code, "Synthetic safe failure"));
      const response = await app.inject({ url });
      expect(response.statusCode).toBe(status);
      expect(response.headers["content-type"]).toContain("application/json");
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.headers["referrer-policy"]).toBe("no-referrer");
      expect(response.json()).toHaveProperty("error.code", code);
      expect(response.body).not.toContain("event:");
      expect(response.body).not.toContain(token);
    },
  );

  it("validates token parameters before invoking the handler", async () => {
    const { app, publicStream } = await setup();
    const response = await app.inject({ url: url.replace(token, "invalid") });
    expect(response.statusCode).toBe(400);
    expect(publicStream).not.toHaveBeenCalled();
  });

  it("redacts unexpected initial failures", async () => {
    const { app, publicGet } = await setup();
    publicGet.mockRejectedValue(new Error(`Private SQL diagnostic ${token}`));
    const response = await app.inject({ url });
    expect(response.statusCode).toBe(500);
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.json()).toHaveProperty("error.code", "internal_error");
    expect(response.body).not.toContain(token);
    expect(response.body).not.toContain("Private SQL diagnostic");
  });

  it("sends a checkout-specific safe failure if the source iterator throws", async () => {
    const { app, publicStream } = await setup();
    publicStream.mockImplementation(async () =>
      (async function* () {
        yield PublicCheckoutStreamEventSchema.parse({
          type: "checkout.snapshot",
          data: redirected,
        });
        throw new Error(`Private provider diagnostic ${token}`);
      })(),
    );
    const response = await app.inject({ url });
    expect(events(response.body)).toEqual([
      { type: "checkout.snapshot", data: redirected },
      { type: "checkout.stream.error", data: { code: "stream_unavailable" } },
    ]);
    expect(response.body).not.toContain(token);
    expect(response.body).not.toContain("Private provider diagnostic");
  });

  it("closes with a safe event when checkout access is lost during streaming", async () => {
    const { app, publicGet } = await setup();
    publicGet
      .mockResolvedValueOnce(redirected)
      .mockRejectedValue(new AppError("unauthorized", `Private diagnostic ${token}`));
    const response = await app.inject({ url });
    expect(events(response.body)).toEqual([
      { type: "checkout.snapshot", data: redirected },
      { type: "checkout.stream.error", data: { code: "access_denied" } },
    ]);
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.body).not.toContain(token);
  });

  it("documents checkout-token parameters, SSE success and JSON errors", async () => {
    const { app } = await setup();
    expect(app.swagger()).toMatchObject({
      paths: {
        "/v1/public/checkout/{checkoutToken}/stream": {
          get: {
            security: [],
            parameters: expect.arrayContaining([
              expect.objectContaining({ in: "path", name: "checkoutToken", required: true }),
            ]),
            responses: {
              200: { content: { "text/event-stream": { schema: { type: "string" } } } },
              401: { content: { "application/json": expect.any(Object) } },
              503: { content: { "application/json": expect.any(Object) } },
            },
          },
        },
      },
    });
  });

  it("closes active public checkout streams when the production plugin shuts down", async () => {
    const { app, publicGet, publicStream } = await setup();
    publicGet.mockResolvedValue(redirected);
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    let request: ClientRequest | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        request = get(`${origin}${url}`, (response) => {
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
        expect(publicStream.mock.calls[0]?.[2].aborted).toBe(true);
        expect(publicGet).toHaveBeenCalledTimes(1);
      } finally {
        request?.destroy();
        await closing;
      }
    } finally {
      request?.destroy();
    }
  });

  it("cancels public checkout polling when an HTTP subscriber disconnects", async () => {
    const { app, publicGet, publicStream } = await setup();
    publicGet.mockResolvedValue(redirected);
    const origin = await app.listen({ host: "127.0.0.1", port: 0 });
    let request: ClientRequest | undefined;
    try {
      const frame = await new Promise<string>((resolve, reject) => {
        request = get(`${origin}${url}`, (response) => {
          response.on("error", () => {});
          response.once("data", (chunk: Buffer) => resolve(chunk.toString("utf8")));
        });
        request.on("error", reject);
        request.setTimeout(2000, () => request?.destroy(new Error("Test SSE response timed out")));
      });
      expect(frame).toContain("checkout.snapshot");
      expect(frame).not.toContain(token);
      const signal = publicStream.mock.calls[0]?.[2];
      expect(signal?.aborted).toBe(false);
      request?.destroy();
      await vi.waitFor(() => expect(signal?.aborted).toBe(true));
      expect(publicGet).toHaveBeenCalledTimes(1);
    } finally {
      request?.destroy();
    }
  });
});
