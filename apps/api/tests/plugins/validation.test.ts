import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import { type EchoBody, echoContract } from "@software/contract";
import Fastify, { type FastifyError } from "fastify";
import { expect, expectTypeOf, it } from "vitest";
import { apiErrorHandler } from "../../src/plugins/errors.js";
import { configureValidation } from "../../src/plugins/validation.js";

it("infers request DTOs and fails closed on unexpected response fields", async () => {
  const app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
  configureValidation(app);
  app.setErrorHandler<FastifyError>(apiErrorHandler);
  app.route({
    ...echoContract,
    handler: async (request) => {
      expectTypeOf(request.body).toEqualTypeOf<EchoBody>();
      // Structural TypeScript typing can admit extra fields; runtime validation must reject them.
      const response = { message: request.body.message, secret: "synthetic-private-value" };
      return response;
    },
  });
  try {
    const response = await app.inject({
      method: "POST",
      url: echoContract.url,
      payload: { message: "synthetic" },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: { code: "internal_error", message: "Internal server error" },
    });
    expect(response.body).not.toContain("synthetic-private-value");
    expect(response.body).not.toContain("unrecognized_keys");
  } finally {
    await app.close();
  }
});
