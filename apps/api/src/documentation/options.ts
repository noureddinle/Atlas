import type { SwaggerOptions } from "@fastify/swagger";
import { transformDocumentationSchema } from "./transform.js";

export function createOpenApiOptions(cookieName = "__Host-software-session"): SwaggerOptions {
  return {
    mode: "dynamic",
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "Atlas API",
        version: "0.0.0",
        description: "Merchant payments and wallets API.",
      },
      components: {
        securitySchemes: {
          sessionBearer: {
            type: "http",
            scheme: "bearer",
            description: "Opaque user session token.",
          },
          sessionCookie: {
            type: "apiKey",
            in: "cookie",
            name: cookieName,
            description:
              "Opaque browser session cookie. Mutations also require a session-bound CSRF proof and a trusted Origin.",
          },
          merchantApiKey: {
            type: "http",
            scheme: "bearer",
            description:
              "Merchant secret API key (`sk_` followed by 32 base62 characters) scoped to one merchant and its permissions.",
          },
          mcpBearer: {
            type: "http",
            scheme: "bearer",
            description: "OAuth access token of an MCP client, limited to one user and merchant.",
          },
        },
      },
    },
    transform: transformDocumentationSchema,
  };
}

export const openApiOptions: SwaggerOptions = createOpenApiOptions();
