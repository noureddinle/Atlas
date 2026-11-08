import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { PaymentSchema, paymentsContract } from "@software/contract/payments";
import Fastify from "fastify";
import { expect, expectTypeOf, it } from "vitest";
import { apiErrorHandler } from "../src/plugins/errors.js";
import { configureValidation } from "../src/plugins/validation.js";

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
