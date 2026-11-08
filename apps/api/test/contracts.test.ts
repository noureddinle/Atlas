import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { apiContracts, featureContracts } from "@software/contract/catalogue";
import { PaymentSchema, paymentsContract } from "@software/contract/payments";
import Fastify from "fastify";
import { expect, expectTypeOf, it } from "vitest";
import { buildContractOpenApi } from "../src/openapi/contracts.js";
import { apiErrorHandler } from "../src/plugins/errors.js";
import { configureValidation } from "../src/plugins/validation.js";

it("generates every declared contract without a database, environment secrets or HTTP listener", async () => {
  const document = await buildContractOpenApi();
  const expected = Object.values(featureContracts).flatMap((group) => Object.values(group));
  expect(document).toMatchObject({
    openapi: "3.1.0",
    components: {
      securitySchemes: {
        sessionBearer: { type: "http", scheme: "bearer" },
        merchantApiKey: { type: "http", scheme: "bearer" },
      },
    },
    paths: {
      "/v1/auth/login": { post: { operationId: "authLogin", security: [] } },
      "/v1/auth/mfa/verify": { post: { operationId: "authVerifyLoginMfa" } },
      "/v1/merchants/{merchantId}/{mode}/payouts": {
        post: {
          security: [{ sessionBearer: [] }, { merchantApiKey: [] }],
          responses: { "201": {}, "401": {}, "403": {}, "409": {} },
        },
      },
      "/v1/merchants/{merchantId}/{mode}/assistant/voice-token": { post: {} },
    },
  });
  const operations = Object.values(document.paths ?? {}).flatMap((path) =>
    Object.entries(path ?? {}).filter(([method]) =>
      ["get", "post", "patch", "delete"].includes(method),
    ),
  );
  expect(operations).toHaveLength(apiContracts.length);
  const serialized = JSON.stringify(document);
  for (const route of expected)
    expect(serialized).toContain(`"operationId":"${route.schema.operationId}"`);
  for (const privateField of [
    "passwordHash",
    "tokenHash",
    "ribEncrypted",
    "credentialsEncrypted",
    "rawCallback",
    "providerReference",
  ]) {
    expect(serialized).not.toContain(`"${privateField}":`);
  }
});

it("preserves Fastify inference and strict validation for a merchant payment route", async () => {
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  configureValidation(app);
  app.setErrorHandler(apiErrorHandler);
  const id = "00000000-0000-4000-8000-000000000001";
  const timestamp = "2026-01-01T00:00:00Z";
  app.route({
    ...paymentsContract.create,
    handler: async (request, reply) => {
      expectTypeOf(request.body.amountMinor).toEqualTypeOf<string>();
      expectTypeOf(request.params.mode).toEqualTypeOf<"test" | "live">();
      return reply.code(201).send({
        payment: PaymentSchema.parse({
          id,
          merchantId: request.params.merchantId,
          walletId: request.body.walletId,
          paymentLinkId: null,
          mode: request.params.mode,
          status: "created",
          amountMinor: request.body.amountMinor,
          amountRefundedMinor: "0",
          currency: "MAD",
          orderRef: "synthetic-order",
          failureCode: null,
          succeededAt: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          version: 0,
        }),
      });
    },
  });
  try {
    const request = {
      method: "POST" as const,
      url: `/v1/merchants/${id}/test/payments`,
      headers: { authorization: "Bearer synthetic-session", "idempotency-key": "synthetic-key" },
      payload: { walletId: id, amountMinor: "9007199254740993", currency: "MAD" },
    };
    const accepted = await app.inject(request);
    expect(accepted.statusCode).toBe(201);
    expect(accepted.json().payment.amountMinor).toBe("9007199254740993");
    const missingKey = await app.inject({
      ...request,
      headers: { authorization: request.headers.authorization },
    });
    expect(missingKey.statusCode).toBe(400);
    const numericMoney = await app.inject({
      ...request,
      payload: { ...request.payload, amountMinor: 1.5 },
    });
    expect(numericMoney.statusCode).toBe(400);
  } finally {
    await app.close();
  }
});
