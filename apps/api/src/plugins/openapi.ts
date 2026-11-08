import swagger from "@fastify/swagger";
import { jsonSchemaTransform } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";

/** Register before routes so OpenAPI describes the same schemas Fastify validates. */
export async function registerOpenApi(app: FastifyInstance) {
  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: { title: "Software API", version: "0.0.0" },
      components: {
        securitySchemes: {
          sessionBearer: {
            type: "http",
            scheme: "bearer",
            description: "Opaque user session token",
          },
          merchantApiKey: {
            type: "http",
            scheme: "bearer",
            description: "Merchant API key with explicit mode and permissions",
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });
}
