import type { SwaggerOptions } from "@fastify/swagger";
import { transformDocumentationSchema } from "./transform.js";

export const openApiOptions: SwaggerOptions = {
  mode: "dynamic",
  openapi: {
    openapi: "3.1.0",
    info: {
      title: "Software API",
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
        merchantApiKey: {
          type: "http",
          scheme: "bearer",
          description: "Merchant API key scoped to permissions and environment.",
        },
      },
    },
  },
  transform: transformDocumentationSchema,
};
