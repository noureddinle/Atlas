import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { MAX_CALLBACK_BODY_BYTES } from "@software/db";
import { AppError } from "@software/shared";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RateLimitMiddleware } from "../../../src/middleware/index.js";
import {
  type PaymentCallbacksService,
  paymentCallbacksRoutes,
} from "../../../src/modules/callbacks/index.js";
import { apiErrorHandler, configureValidation } from "../../../src/plugins/index.js";

const paymentId = "00000000-0000-4000-8000-000000000001";
const url = `/v1/callbacks/payments/${paymentId}`;

type Receipt = Awaited<ReturnType<PaymentCallbacksService["receive"]>>;

async function setup(outcome: Receipt["outcome"] = "verified") {
  const receive = vi.fn<PaymentCallbacksService["receive"]>(async () => ({
    callbackId: "42",
    outcome,
    duplicate: false,
  }));
  const rateLimit = vi.fn<RateLimitMiddleware>(async () => {});
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  await app.register(paymentCallbacksRoutes, { service: { receive }, rateLimit });
  await app.ready();
  apps.push(app);
  return { app, receive, rateLimit };
}

const apps: Awaited<ReturnType<typeof Fastify>>[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("payment callback route", () => {
  it.each([
    ["application/x-www-form-urlencoded", "oid=ord_1&HASH=a%2Bb%3D&amount=10.00&amount=11.00"],
    ["application/json", '{ "b": 1,   "a": "\\u00e9", "b": 2 }'],
    ["text/plain", "  signed payload with trailing spaces  \n"],
  ])("passes a %s body to the service as the exact unparsed bytes", async (type, body) => {
    const { app, receive } = await setup();

    const response = await app.inject({
      method: "POST",
      url,
      headers: { "content-type": type, "x-provider-signature": "sig" },
      payload: body,
    });

    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ accepted: true });
    const [id, rawBody, headers] = receive.mock.calls[0] ?? [];
    expect(id).toBe(paymentId);
    expect(Buffer.isBuffer(rawBody)).toBe(true);
    expect(rawBody?.toString("utf8")).toBe(body);
    expect(headers).toMatchObject({ "x-provider-signature": "sig" });
  });

  it.each([
    ["invalid_signature", 401, "unauthorized"],
    ["invalid_payload", 400, "validation_error"],
  ] as const)("maps an %s outcome to %i", async (outcome, status, code) => {
    const { app } = await setup(outcome);

    const response = await app.inject({
      method: "POST",
      url,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "oid=ord_1",
    });

    expect(response.statusCode).toBe(status);
    expect(response.json()).toMatchObject({ error: { code } });
  });

  it("acknowledges unsupported provider events", async () => {
    const { app } = await setup("unsupported_event");

    const response = await app.inject({
      method: "POST",
      url,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "oid=ord_1",
    });

    expect(response.statusCode).toBe(202);
  });

  it("rejects a malformed payment id before calling the service", async () => {
    const { app, receive } = await setup();

    const response = await app.inject({
      method: "POST",
      url: "/v1/callbacks/payments/not-a-uuid",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "oid=ord_1",
    });

    expect(response.statusCode).toBe(400);
    expect(receive).not.toHaveBeenCalled();
  });

  it("rejects bodies over the callback limit without calling the service", async () => {
    const { app, receive } = await setup();

    const response = await app.inject({
      method: "POST",
      url,
      headers: { "content-type": "text/plain" },
      payload: "a".repeat(MAX_CALLBACK_BODY_BYTES + 1),
    });

    expect(response.statusCode).toBe(413);
    expect(receive).not.toHaveBeenCalled();
  });

  it("rejects content types the parser does not keep raw", async () => {
    const { app, receive } = await setup();

    const response = await app.inject({
      method: "POST",
      url,
      headers: { "content-type": "application/xml" },
      payload: "<oid>ord_1</oid>",
    });

    expect(response.statusCode).toBe(415);
    expect(receive).not.toHaveBeenCalled();
  });

  it("applies the dedicated callback rate limit before calling the service", async () => {
    const { app, receive, rateLimit } = await setup();
    rateLimit.mockRejectedValue(new AppError("rate_limited", "Too many requests."));

    const response = await app.inject({
      method: "POST",
      url,
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "oid=ord_1",
    });

    expect(response.statusCode).toBe(429);
    expect(rateLimit).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      bucket: "callbacks:payments",
    });
    expect(receive).not.toHaveBeenCalled();
  });
});
