import { Writable } from "node:stream";
import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { BlindIndexer, FieldEncryptor, LocalKeyProvider, sha256 } from "@software/crypto";
import type { CheckoutSession, Payment } from "@software/db";
import { CheckoutSessionError, PaymentError } from "@software/db";
import type { CreatePaymentInput, CreatePaymentResult } from "@software/gateways";
import Fastify from "fastify";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IdempotencyPayload } from "../../../src/idempotency/index.js";
import type { AuthContext } from "../../../src/middleware/index.js";
import { decryptCheckoutRedirect } from "../../../src/modules/checkout/encryption.js";
import { checkoutRoutes, createCheckoutService } from "../../../src/modules/checkout/index.js";
import { apiErrorHandler } from "../../../src/plugins/errors.js";
import { configureValidation } from "../../../src/plugins/validation.js";

const mocks = vi.hoisted(() => ({
  depth: 0,
  claimed: false,
  ciphertext: null as string | null,
  records: new Map<string, { hash: string; code: number | null; body: IdempotencyPayload }>(),
  route: vi.fn(),
  view: vi.fn(),
  lock: vi.fn(),
  prepare: vi.fn(),
  record: vi.fn(),
  membership: vi.fn(),
  createSession: vi.fn(),
  expire: vi.fn(),
}));

vi.mock("@software/db", async (original) => ({
  ...(await original<typeof import("@software/db")>()),
  withTransaction: async (_db: unknown, fn: (trx: unknown) => Promise<unknown>) => {
    mocks.depth++;
    try {
      return await fn({});
    } finally {
      mocks.depth--;
    }
  },
  findCheckoutSessionByTokenHash: mocks.route,
  findPublicCheckoutSessionByTokenHash: mocks.view,
  lockCheckoutSessionForPayment: mocks.lock,
  prepareCheckoutPayment: mocks.prepare,
  recordCheckoutPaymentRedirect: mocks.record,
  createCheckoutSession: mocks.createSession,
  expireCheckoutSession: mocks.expire,
  beginIdempotentRequest: async (
    _trx: unknown,
    input: { idempotency_key: string; request_hash: string },
  ) => {
    const existing = mocks.records.get(input.idempotency_key);
    if (existing) {
      if (existing.hash !== input.request_hash) return { state: "mismatch" };
      return existing.code === null
        ? { state: "in_progress" }
        : { state: "replay", response_code: existing.code, response_body: existing.body };
    }
    mocks.records.set(input.idempotency_key, { hash: input.request_hash, code: null, body: null });
    return { state: "started", recovered: false, lock_token: "synthetic-lock" };
  },
  completeIdempotentRequest: async (
    _trx: unknown,
    input: { idempotency_key: string; response_code: number; response_body: IdempotencyPayload },
  ) => {
    const row = mocks.records.get(input.idempotency_key);
    if (!row) return false;
    row.code = input.response_code;
    row.body = input.response_body;
    return true;
  },
  releaseIdempotentRequest: async (_trx: unknown, input: { idempotency_key: string }) =>
    mocks.records.delete(input.idempotency_key),
}));

vi.mock("../../../src/middleware/merchant-membership.js", () => ({
  lockMerchantAccess: mocks.membership,
  requireMerchantAccess: mocks.membership,
}));

const id = "00000000-0000-4000-8000-000000000001";
const paymentId = "00000000-0000-4000-8000-000000000002";
const otherId = "00000000-0000-4000-8000-000000000003";
const token = `checkout_${"x".repeat(43)}`;
const session: CheckoutSession = {
  invoice_id: null,
  tax_calculation: "manual",
  default_tax_rate_id: null,
  issuer_vat_status: null,
  subtotal_minor: 1000n,
  discount_minor: 0n,
  tax_minor: 0n,
  inclusive_tax_minor: 0n,
  id,
  merchant_id: id,
  wallet_id: id,
  mode: "test",
  status: "redirected",
  payment_link_id: null,
  payment_id: paymentId,
  customer_id: null,
  amount_minor: 1000n,
  currency: "MAD",
  locale: "fr",
  success_url: "https://shop.example/ok",
  cancel_url: "https://shop.example/cancel",
  branding: {},
  metadata: {},
  expires_at: new Date("2099-01-01"),
  completed_at: null,
  created_at: new Date("2026-01-01"),
};
const payment = {
  id: paymentId,
  merchant_id: id,
  mode: "test",
  order_ref: "pay_test_synthetic",
  amount_minor: 1000n,
} as Payment;
const context: AuthContext = {
  principal: { kind: "checkout_token", checkoutSessionId: id, mode: "test" },
};

function fixture() {
  const encryption = new FieldEncryptor({
    keyProvider: new LocalKeyProvider({
      keys: { test: Buffer.alloc(32, 7) },
      currentKeyId: "test",
    }),
    dataKeyCache: false,
  });
  const response = {
    redirectUrl: "https://provider.example/hosted",
    orderRef: payment.order_ref,
    formFields: { oid: payment.order_ref },
  };
  const create = vi.fn(async (_input: CreatePaymentInput) => {
    expect(mocks.depth).toBe(0);
    return response;
  });
  const recover = vi.fn(async (_input: CreatePaymentInput): Promise<CreatePaymentResult | null> => {
    expect(mocks.depth).toBe(0);
    return response;
  });
  const gateway = {
    createPayment: create,
    recoverPayment: recover,
    verifyCallback: vi.fn(),
    refund: vi.fn(),
  };
  const resolveGateway = vi.fn(async (_payment: Payment) => ({
    gateway,
    callbackUrl: "https://api.example/callback",
    allowedHostedOrigins: ["https://provider.example"],
  }));
  const options = {
    db: {} as import("@software/db").DatabaseClient,
    crypto: {
      fieldEncryptor: encryption,
      blindIndexer: new BlindIndexer({ key: Buffer.alloc(32, 9) }),
    },
    responseEncryption: encryption,
    publicCheckoutBaseUrl: "https://checkout.example/c/",
    getAllowedRedirectOrigins: vi.fn(async () => ["https://shop.example"]),
    resolveGateway,
  };
  return {
    service: createCheckoutService(options),
    create,
    recover,
    response,
    encryption,
    options,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.depth = 0;
  mocks.claimed = false;
  mocks.ciphertext = null;
  mocks.records.clear();
  mocks.route.mockResolvedValue(session);
  mocks.lock.mockResolvedValue(session);
  mocks.membership.mockResolvedValue(undefined);
  mocks.createSession.mockResolvedValue({ ...session, status: "open", payment_id: null });
  mocks.expire.mockResolvedValue({ session: { ...session, status: "expired" }, changed: true });
  mocks.view.mockResolvedValue({
    ...session,
    merchant_display_name: "Synthetic shop",
    line_items: [],
    customer_email: "synthetic@example.invalid",
  });
  mocks.prepare.mockImplementation(async () => {
    expect(mocks.depth).toBeGreaterThan(0);
    const claimed = !mocks.claimed;
    mocks.claimed = true;
    return {
      session,
      payment,
      claimed,
      provider_idempotency_key: "software:payment:test:synthetic",
      redirect_encrypted: mocks.ciphertext,
    };
  });
  mocks.record.mockImplementation(async (_trx, input) => {
    expect(mocks.depth).toBeGreaterThan(0);
    mocks.ciphertext ??= input.redirect_encrypted;
    return mocks.ciphertext;
  });
});

describe("checkout payment orchestration", () => {
  it("commits the claim before I/O and replays encrypted responses without another gateway call", async () => {
    const f = fixture();
    const first = await f.service.pay(context, token, {}, "same-key");
    expect(await f.service.pay(context, token, {}, "same-key")).toEqual(first);
    expect(f.create).toHaveBeenCalledTimes(1);
    expect(f.recover).not.toHaveBeenCalled();
    expect(mocks.prepare).toHaveBeenCalledTimes(1);
    const stored = JSON.stringify([...mocks.records.values()]);
    expect(stored).toContain("encrypted-v1");
    expect(stored).not.toContain(f.response.redirectUrl);
    expect(stored).not.toContain(token);
    expect(mocks.ciphertext).not.toContain(f.response.redirectUrl);
    const input = mocks.prepare.mock.calls[0]?.[1];
    expect(input).toMatchObject({ public_token_hash: sha256(token), checkout_session_id: id });
    expect(input.idempotency_key).not.toBe("same-key");
  });

  it("reuses the current redirect even when a caller chooses a new HTTP key", async () => {
    const f = fixture();
    const first = await f.service.pay(context, token, {}, "first-key");
    expect(await f.service.pay(context, token, {}, "second-key")).toEqual(first);
    expect(f.create).toHaveBeenCalledTimes(1);
    expect(f.recover).not.toHaveBeenCalled();
  });

  it("rejects body drift before another provider operation", async () => {
    const f = fixture();
    await f.service.pay(context, token, {}, "same-key");
    await expect(
      f.service.pay(context, token, { customerName: "Another name" }, "same-key"),
    ).rejects.toMatchObject({ code: "idempotency_conflict" });
    expect(f.create).toHaveBeenCalledTimes(1);
  });

  it("rejects another session or mode before preparing a payment", async () => {
    const f = fixture();
    for (const principal of [
      { kind: "checkout_token" as const, checkoutSessionId: otherId, mode: "test" as const },
      { kind: "checkout_token" as const, checkoutSessionId: id, mode: "live" as const },
    ])
      await expect(f.service.pay({ principal }, token, {}, "key")).rejects.toMatchObject({
        code: "unauthorized",
      });
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(f.create).not.toHaveBeenCalled();
  });

  it("rechecks expiry before replay", async () => {
    const f = fixture();
    await f.service.pay(context, token, {}, "same-key");
    mocks.lock.mockRejectedValue(new CheckoutSessionError("session_expired"));
    await expect(f.service.pay(context, token, {}, "same-key")).rejects.toMatchObject({
      code: "conflict",
    });
    expect(f.create).toHaveBeenCalledTimes(1);
  });

  it("recovers the same instruction after an uncertain result instead of resubmitting", async () => {
    const f = fixture();
    f.create.mockRejectedValueOnce(new Error("synthetic timeout"));
    await expect(f.service.pay(context, token, {}, "same-key")).rejects.toMatchObject({
      code: "service_unavailable",
    });
    await f.service.pay(context, token, {}, "same-key");
    expect(f.create).toHaveBeenCalledTimes(1);
    expect(f.recover).toHaveBeenCalledTimes(1);
    expect(f.recover.mock.calls[0]).toEqual(f.create.mock.calls[0]);
  });

  it("fails closed when recovery cannot find the instruction", async () => {
    const f = fixture();
    mocks.claimed = true;
    f.recover.mockResolvedValueOnce(null);
    await expect(f.service.pay(context, token, {}, "key")).rejects.toMatchObject({
      code: "service_unavailable",
    });
    expect(f.create).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("does not resubmit when an adapter has no recovery method", async () => {
    const f = fixture();
    mocks.claimed = true;
    const resolution = await f.options.resolveGateway(payment);
    Reflect.deleteProperty(resolution.gateway, "recoverPayment");
    await expect(f.service.pay(context, token, {}, "key")).rejects.toMatchObject({
      code: "service_unavailable",
    });
    expect(f.create).not.toHaveBeenCalled();
  });

  it("rejects a provider response that cannot fit safely in the encrypted HTTP cache", async () => {
    const f = fixture();
    const fields = Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [`field_${index}`, "x".repeat(4096)]),
    );
    f.create.mockResolvedValueOnce({
      ...f.response,
      formFields: { ...f.response.formFields, ...fields },
    });
    await expect(f.service.pay(context, token, {}, "key")).rejects.toMatchObject({
      code: "gateway_error",
    });
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it.each(["order", "origin"])("rejects a provider %s mismatch", async (kind) => {
    const f = fixture();
    f.create.mockResolvedValueOnce({
      ...f.response,
      ...(kind === "order"
        ? { orderRef: "other-order" }
        : { redirectUrl: "https://unexpected.example/pay" }),
    });
    await expect(f.service.pay(context, token, {}, "key")).rejects.toMatchObject({
      code: "gateway_error",
    });
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("binds stored redirect encryption to its checkout, payment and mode", async () => {
    const f = fixture();
    await f.service.pay(context, token, {}, "key");
    await expect(
      decryptCheckoutRedirect(
        mocks.ciphertext ?? "",
        {
          merchant_id: id,
          mode: "live",
          checkout_session_id: id,
          payment_id: paymentId,
        },
        f.encryption,
      ),
    ).rejects.toThrow("could not be decoded");
  });

  it("keeps public request keys independent across checkout sessions", async () => {
    const f = fixture();
    await f.service.pay(context, token, {}, "same-key");
    mocks.claimed = false;
    mocks.ciphertext = null;
    mocks.route.mockResolvedValue({ ...session, id: otherId });
    mocks.prepare.mockResolvedValueOnce({
      session: { ...session, id: otherId },
      payment,
      claimed: true,
      provider_idempotency_key: "another-instruction",
      redirect_encrypted: null,
    });
    await f.service.pay(
      { principal: { kind: "checkout_token", checkoutSessionId: otherId, mode: "test" } },
      token,
      {},
      "same-key",
    );
    expect(mocks.records.size).toBe(2);
    expect(f.create).toHaveBeenCalledTimes(2);
  });

  it("authenticates by digest and exposes only the public DTO", async () => {
    const f = fixture();
    expect(await f.service.authenticate(token)).toEqual(context.principal);
    expect(mocks.route).toHaveBeenCalledWith(expect.anything(), sha256(token));
    const result = await f.service.publicGet(context, token);
    expect(result.checkoutSession.amountMinor).toBe("1000");
    expect(result.checkoutSession).not.toHaveProperty("merchantId");
    expect(result.checkoutSession).not.toHaveProperty("customer_email");
    expect(result.checkoutSession).not.toHaveProperty("metadata");
    mocks.route.mockResolvedValueOnce(undefined);
    await expect(f.service.authenticate(token)).rejects.toMatchObject({ code: "unauthorized" });
  });

  it("composes the token-bound public reader into streaming without invoking payment processing", async () => {
    const f = fixture();
    const controller = new AbortController();
    const source = await f.service.publicStream(context, token, controller.signal);
    const iterator = source[Symbol.asyncIterator]();
    try {
      const event = await iterator.next();
      expect(event.value).toMatchObject({
        type: "checkout.snapshot",
        data: { checkoutSession: { status: "redirected", amountMinor: "1000" } },
      });
      expect(JSON.stringify(event.value)).not.toContain(token);
      expect(JSON.stringify(event.value)).not.toContain("synthetic@example.invalid");
      expect(mocks.view).toHaveBeenCalledWith(expect.anything(), sha256(token));
      controller.abort();
      expect((await iterator.next()).done).toBe(true);
      expect(mocks.view).toHaveBeenCalledTimes(1);
      expect(mocks.prepare).not.toHaveBeenCalled();
      expect(f.create).not.toHaveBeenCalled();
      expect(f.recover).not.toHaveBeenCalled();
    } finally {
      controller.abort();
      await iterator.return?.();
    }
  });

  it("rejects an unavailable checkout through the composed stream before returning an iterator", async () => {
    const f = fixture();
    mocks.view.mockResolvedValueOnce(undefined);
    await expect(
      f.service.publicStream(context, token, new AbortController().signal),
    ).rejects.toMatchObject({ code: "unauthorized" });
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(f.create).not.toHaveBeenCalled();
  });
});

describe("merchant checkout commands", () => {
  const merchantContext = {
    principal: { kind: "session", user: { id } },
    merchant: { merchantId: id, mode: "test", role: "owner" },
  } as unknown as AuthContext;
  const body = {
    walletId: id,
    amountMinor: "1000",
    currency: "MAD" as const,
    successUrl: "https://shop.example/ok",
    cancelUrl: "https://shop.example/cancel",
  };

  it("replays the original secret checkout URL and stores only the token digest in the session", async () => {
    const f = fixture();
    const first = await f.service.create(merchantContext, body, "key");
    expect(await f.service.create(merchantContext, body, "key")).toEqual(first);
    expect(mocks.createSession).toHaveBeenCalledTimes(1);
    expect(mocks.membership).toHaveBeenCalledTimes(2);
    const secret = new URL(first.url).pathname.split("/").at(-1) ?? "";
    expect(mocks.createSession.mock.calls[0]?.[1]).toMatchObject({
      wallet_id: id,
      public_token_hash: sha256(secret),
    });
    expect(JSON.stringify([...mocks.records.values()])).not.toContain(secret);
    mocks.membership.mockRejectedValueOnce(new Error("synthetic revoked access"));
    await expect(f.service.create(merchantContext, body, "key")).rejects.toThrow("revoked access");
  });

  it("validates integer ranges and line totals before a database mutation", async () => {
    const f = fixture();
    for (const invalid of [
      { ...body, amountMinor: "9223372036854775808" },
      { ...body, lineItems: [{ name: "Item", quantity: 2, unitAmountMinor: "1" }] },
    ])
      await expect(f.service.create(merchantContext, invalid, "key")).rejects.toMatchObject({
        code: "validation_error",
      });
    expect(mocks.createSession).not.toHaveBeenCalled();
  });

  it("creates invoice checkout with only the invoice reference and routing options", async () => {
    const f = fixture();
    const { amountMinor: _amount, currency: _currency, ...common } = body;
    const invoiceBody = { ...common, invoiceId: otherId };
    mocks.createSession.mockResolvedValue({
      ...session,
      invoice_id: otherId,
      status: "open",
      payment_id: null,
    });
    const created = await f.service.create(merchantContext, invoiceBody, "invoice-key");
    expect(created.checkoutSession.invoiceId).toBe(otherId);
    const input = mocks.createSession.mock.calls[0]?.[1];
    expect(input).toMatchObject({ invoice_id: otherId, wallet_id: id });
    for (const field of [
      "amount_minor",
      "currency",
      "customer_id",
      "line_items",
      "tax_calculation",
      "default_tax_rate_id",
    ])
      expect(input).not.toHaveProperty(field);
    expect(await f.service.create(merchantContext, invoiceBody, "invoice-key")).toEqual(created);
    expect(mocks.createSession).toHaveBeenCalledTimes(1);
    await expect(
      f.service.create(merchantContext, { ...invoiceBody, amountMinor: "1" }, "other-key"),
    ).rejects.toMatchObject({ code: "validation_error" });
  });

  it("passes tax selections and quoted payable amounts through without losing explicit null", async () => {
    const f = fixture();
    const input = {
      ...body,
      amountMinor: "1200",
      taxCalculation: "rates" as const,
      defaultTaxRateId: id,
      lineItems: [
        { name: "Taxed", quantity: 1, unitAmountMinor: "1000" },
        { name: "Opt out", quantity: 1, unitAmountMinor: "0", taxRateId: null },
      ],
    };
    mocks.createSession.mockResolvedValueOnce({
      ...session,
      amount_minor: 1200n,
      subtotal_minor: 1000n,
      tax_calculation: "rates",
      default_tax_rate_id: id,
      issuer_vat_status: "registered",
      tax_minor: 200n,
    });
    const result = await f.service.create(merchantContext, input, "tax-key");
    expect(mocks.createSession.mock.calls[0]?.[1]).toMatchObject({
      tax_calculation: "rates",
      default_tax_rate_id: id,
      amount_minor: 1200n,
      line_items: [
        { name: "Taxed", quantity: 1, unit_amount_minor: 1000n },
        { name: "Opt out", quantity: 1, unit_amount_minor: 0n, tax_rate_id: null },
      ],
    });
    expect(result.checkoutSession).toMatchObject({
      amountMinor: "1200",
      taxMinor: "200",
      taxCalculation: "rates",
      defaultTaxRateId: id,
    });
    await expect(
      f.service.create(merchantContext, { ...input, defaultTaxRateId: null }, "tax-key"),
    ).rejects.toMatchObject({ code: "idempotency_conflict" });
  });

  it("expires atomically and rechecks write access before replay", async () => {
    const f = fixture();
    const first = await f.service.expire(merchantContext, id, "key");
    expect(first.checkoutSession.status).toBe("expired");
    expect(await f.service.expire(merchantContext, id, "key")).toEqual(first);
    expect(mocks.expire).toHaveBeenCalledTimes(1);
    expect(mocks.membership).toHaveBeenCalledTimes(2);
  });
});

it("registers the checkout routes with strict schemas and private response headers", async () => {
  const f = fixture();
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  app.decorateRequest("auth", null);
  app.addHook("preHandler", async (request) => {
    request.auth = context;
  });
  await app.register(checkoutRoutes, { service: f.service });
  try {
    const view = await app.inject(`/v1/public/checkout/${token}`);
    expect(view.statusCode).toBe(200);
    expect(view.headers["cache-control"]).toBe("no-store");
    expect(view.headers["referrer-policy"]).toBe("no-referrer");
    const url = `/v1/public/checkout/${token}/pay`;
    expect((await app.inject({ method: "POST", url, payload: {} })).statusCode).toBe(400);
    expect(
      (
        await app.inject({
          method: "POST",
          url,
          headers: { "idempotency-key": "key" },
          payload: { amountMinor: "1", walletId: otherId },
        })
      ).statusCode,
    ).toBe(400);
    expect(f.create).not.toHaveBeenCalled();
    const result = await app.inject({
      method: "POST",
      url,
      headers: { "idempotency-key": "key" },
      payload: {},
    });
    expect(result.statusCode).toBe(200);
    expect(result.json().redirect.method).toBe("POST");
    mocks.prepare.mockRejectedValueOnce(new PaymentError("verification_required"));
    const blocked = await app.inject({
      method: "POST",
      url,
      headers: { "idempotency-key": "another-key" },
      payload: {},
    });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error.code).toBe("forbidden");
  } finally {
    await app.close();
  }
});

it("registers origin operations through the checkout plugin and rejects unknown update fields", async () => {
  const f = fixture();
  const origin = {
    id,
    merchantId: id,
    mode: "test" as const,
    origin: "https://shop.example",
    active: true,
    createdAt: "2026-11-13T00:00:00Z",
    updatedAt: "2026-11-13T00:00:00Z",
  };
  const create = vi.spyOn(f.service, "createOrigin").mockResolvedValue({ checkoutOrigin: origin });
  const list = vi
    .spyOn(f.service, "listOrigins")
    .mockResolvedValue({ items: [origin], nextCursor: null });
  const get = vi.spyOn(f.service, "getOrigin").mockResolvedValue({ checkoutOrigin: origin });
  const update = vi
    .spyOn(f.service, "updateOrigin")
    .mockResolvedValue({ checkoutOrigin: { ...origin, active: false } });
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  app.decorateRequest("auth", null);
  await app.register(checkoutRoutes, { service: f.service });
  const url = `/v1/merchants/${id}/test/checkout-origins`;
  const headers = { authorization: "Bearer synthetic-session", "idempotency-key": "origin-key" };
  try {
    expect(
      (await app.inject({ method: "POST", url, headers, payload: { origin: origin.origin } }))
        .statusCode,
    ).toBe(201);
    expect(create).toHaveBeenCalledWith(null, { origin: origin.origin }, "origin-key");
    expect((await app.inject({ method: "GET", url, headers })).statusCode).toBe(200);
    expect(list).toHaveBeenCalledWith(null, {});
    expect((await app.inject({ method: "GET", url: `${url}/${id}`, headers })).statusCode).toBe(
      200,
    );
    expect(get).toHaveBeenCalledWith(null, id);
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `${url}/${id}`,
          headers,
          payload: { active: false },
        })
      ).statusCode,
    ).toBe(200);
    expect(update).toHaveBeenCalledWith(null, id, { active: false }, "origin-key");
    expect(
      (
        await app.inject({
          method: "PATCH",
          url: `${url}/${id}`,
          headers,
          payload: { active: true, origin: "https://other.example" },
        })
      ).statusCode,
    ).toBe(400);
    expect(update).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
  }
});

it("keeps capability tokens out of automatic request logs", async () => {
  const f = fixture();
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs.push(chunk.toString());
      done();
    },
  });
  const app = Fastify({ logger: { level: "info", stream } }).withTypeProvider<ZodTypeProvider>();
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  app.decorateRequest("auth", null);
  app.addHook("preHandler", async (request) => {
    request.auth = context;
  });
  await app.register(checkoutRoutes, { service: f.service });
  try {
    expect((await app.inject(`/v1/public/checkout/${token}`)).statusCode).toBe(200);
    expect(logs.join("")).toContain("/v1/public/checkout/:checkoutToken");
    expect(logs.join("")).not.toContain(token);
  } finally {
    await app.close();
  }
});
